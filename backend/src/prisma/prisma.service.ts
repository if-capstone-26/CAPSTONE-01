import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  /** Builds the client with the pg driver adapter from DATABASE_URL. */
  constructor(config: ConfigService) {
    super({
      adapter: new PrismaPg({
        connectionString: config.getOrThrow<string>('DATABASE_URL'),
      }),
    });
  }

  /** Opens the connection pool when the app starts. */
  async onModuleInit() {
    await this.$connect();
  }

  /** Closes the connection pool on shutdown. */
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
