import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { userFromRequest } from "../../lib/auth";
import { server } from "../../lib/mcp";

async function handle(req: Request) {
  const u = await userFromRequest(req);
  if (!u) return Response.json({ error: "missing or invalid bearer token" }, { status: 401 });
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server(u).connect(transport);
  return transport.handleRequest(req);
}
export { handle as GET, handle as POST, handle as DELETE };
