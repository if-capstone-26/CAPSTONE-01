import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toId } from '../common/serialize.js';
import { AuthUser } from '../auth/auth.types.js';
import { CreateSelectionDto } from './dto/create-selection.dto.js';
import { SelectionQueryDto } from './dto/selection-query.dto.js';
import { historyInclude, toHistoryItem } from './recommendations.mapper.js';
import {
  selectionJurisdiction,
  toOperationalScope,
} from './operational-scope.js';
import {
  RecommendationRunsService,
  RunView,
} from './recommendation-runs.service.js';

const TIMEZONE_OFFSET = '+07:00';
const TOP_RECOMMENDATIONS = 10;

@Injectable()
export class SelectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: RecommendationRunsService,
  ) {}

  /** Saves the caller's picks for a run once; the DB trigger then bumps the user/area/region/global scores. */
  async select(
    user: AuthUser,
    runId: bigint,
    dto: CreateSelectionDto,
  ): Promise<RunView> {
    const scope = toOperationalScope(user);
    const itemIds = dto.itemIds.map((id) => BigInt(id));

    try {
      await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ id: bigint }[]>`
          SELECT id FROM summary_runs
          WHERE id = ${runId} AND user_id = ${scope.id} AND status = 'completed'
          FOR UPDATE`;
        if (locked.length === 0) {
          throw new NotFoundException('Run not found');
        }

        const existing = await tx.recommendationSelection.count({
          where: { summaryRunId: runId, userId: scope.id },
        });
        if (existing > 0) {
          throw new ConflictException(
            'Selections for this run were already saved',
          );
        }

        const items = await tx.runClusterRecommendation.findMany({
          where: { id: { in: itemIds }, runCluster: { summaryRunId: runId } },
          select: { id: true, recommendationId: true },
        });
        if (items.length !== itemIds.length) {
          throw new BadRequestException('Every item must belong to this run');
        }

        await tx.recommendationSelection.createMany({
          data: items.map((item) => ({
            runClusterRecommendationId: item.id,
            recommendationId: item.recommendationId,
            summaryRunId: runId,
            userId: scope.id,
            areaId: scope.areaId,
            regionId: scope.regionId,
            note: dto.note,
          })),
        });
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          'Selections for this run were already saved',
        );
      }
      throw err;
    }
    return this.runs.getRun(user, runId);
  }

  /** Lists selections within the caller's jurisdiction, newest first, with optional filters. */
  async history(user: AuthUser, query: SelectionQueryDto) {
    const where = this.buildWhere(user, query);
    const [total, rows] = await Promise.all([
      this.prisma.recommendationSelection.count({ where }),
      this.prisma.recommendationSelection.findMany({
        where,
        include: historyInclude,
        orderBy: [{ selectedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      items: rows.map(toHistoryItem),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** Summarizes selections within the caller's jurisdiction: total count and most-chosen recommendations. */
  async stats(user: AuthUser, query: SelectionQueryDto) {
    const where = this.buildWhere(user, query);
    const [total, groups] = await Promise.all([
      this.prisma.recommendationSelection.count({ where }),
      this.prisma.recommendationSelection.groupBy({
        by: ['recommendationId'],
        where,
        _count: { _all: true },
        _max: { selectedAt: true },
        orderBy: { _count: { recommendationId: 'desc' } },
        take: TOP_RECOMMENDATIONS,
      }),
    ]);
    const recommendations = await this.prisma.recommendation.findMany({
      where: { id: { in: groups.map((g) => g.recommendationId) } },
      select: { id: true, title: true, source: true },
    });
    const byId = new Map(recommendations.map((r) => [r.id, r]));

    return {
      totalSelections: total,
      topRecommendations: groups.map((g) => ({
        recommendationId: toId(g.recommendationId),
        title: byId.get(g.recommendationId)?.title ?? null,
        source: byId.get(g.recommendationId)?.source ?? null,
        selectionCount: g._count._all,
        lastSelectedAt: g._max.selectedAt?.toISOString() ?? null,
      })),
    };
  }

  /** Combines the jurisdiction scope with the optional query filters. */
  private buildWhere(
    user: AuthUser,
    query: SelectionQueryDto,
  ): Prisma.RecommendationSelectionWhereInput {
    const filters: Prisma.RecommendationSelectionWhereInput[] = [
      selectionJurisdiction(user),
    ];
    if (query.ukoCode) {
      filters.push({ user: { uko: { code: query.ukoCode } } });
    }
    if (query.areaCode) {
      filters.push({ area: { code: query.areaCode } });
    }
    if (query.userId) {
      filters.push({ userId: BigInt(query.userId) });
    }
    if (query.from) {
      filters.push({
        selectedAt: {
          gte: new Date(`${query.from}T00:00:00${TIMEZONE_OFFSET}`),
        },
      });
    }
    if (query.to) {
      const end = new Date(`${query.to}T00:00:00${TIMEZONE_OFFSET}`);
      end.setUTCDate(end.getUTCDate() + 1);
      filters.push({ selectedAt: { lt: end } });
    }
    return { AND: filters };
  }
}
