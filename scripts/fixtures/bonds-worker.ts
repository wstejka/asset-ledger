import { runReferenceCases, type ReferenceFixtures } from "./bond-reference-runner.ts";

/** Local verification only. This fixture has no secrets, bindings or hosted route. */
export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") return new Response("POST required", { status: 405 });
    const fixtures = (await request.json()) as ReferenceFixtures;
    return Response.json(runReferenceCases(fixtures));
  },
};
