// S7 / SC-03: every drill-down (GET /api/uko/:code) and summary-report download must leave an audit
// record (actor, target, time).
//
// SECURITY FINDING (compliance gap, OPEN QUESTION Q5): the backend has no audit log at all; there is
// no audit model in prisma/schema.prisma and no code writing one, and there is no report download
// endpoint. Repro: call GET /api/uko/1005 as the Area Medan 1 head, then look for any table or log
// line naming the caller and UKO 1005; there is none.
describe('Security: audit trail (e2e, S7, SC-03)', () => {
  it.todo(
    'SECURITY FINDING SC-03: GET /api/uko/:code by an Area Head writes an audit record (actor, target, time)',
  );
  it.todo(
    'SECURITY FINDING SC-03: downloading the summary report writes an audit record (no download endpoint yet)',
  );
});
