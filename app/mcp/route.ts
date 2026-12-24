import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { userFromRequest } from "../../lib/auth";
import * as shop from "../../lib/commerce";

const dish = z.object({ dish_id: z.string(), name: z.string(), price: z.number(), veg_type: z.string(), spice_level: z.number(), allergens: z.array(z.string()), rating: z.number(), prep_minutes: z.number() });
const cart = {
  restaurant_id: z.string().nullable(), restaurant_name: z.string().nullable(),
  items: z.array(z.object({ dish_id: z.string(), name: z.string(), qty: z.number(), price: z.number(), line_total: z.number() })),
  total: z.number(), eta_minutes: z.number().nullable(), over_budget: z.boolean(), requires_high_value_confirmation: z.boolean(),
};
const status = { order_id: z.string(), status: z.string(), total: z.number(), eta_minutes: z.number() };
const num = z.number().optional();

function server(u: any) {
  const s = new McpServer({ name: "twiggy", version: "1.0.0" });
  const tool = (name: string, description: string, input: any, output: any, run: (a: any) => Promise<any>) =>
    s.registerTool(name, { description, inputSchema: input, outputSchema: output }, async (a: any) => {
      try {
        const data = await run(a);
        return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
      } catch (e) {
        if (!(e instanceof shop.Refusal)) console.error(e);
        return { isError: true, content: [{ type: "text" as const, text: e instanceof shop.Refusal ? e.message : "internal error" }] };
      }
    });

  tool("search_restaurants", "Search open restaurants in the user's city. Results already respect diet and allergens. query matches dish names.",
    { query: z.string().optional(), cuisine: z.string().optional(), veg_only: z.boolean().optional(), max_price: num, min_rating: num, max_eta_minutes: num, min_spice: num, max_spice: num, limit: z.number().int().min(1).max(20).optional() },
    { restaurants: z.array(z.object({ restaurant_id: z.string(), name: z.string(), cuisine: z.string(), rating: z.number(), eta_minutes: z.number(), dishes: z.array(dish) })) },
    (a) => shop.search(u, a));
  tool("get_menu", "Menu of one restaurant, without dishes unsafe for this user.", { restaurant_id: z.string() },
    { restaurant_id: z.string(), name: z.string(), open_now: z.boolean(), dishes: z.array(dish), hidden_for_your_profile: z.number() },
    (a) => shop.menu(u, a.restaurant_id));
  tool("add_to_cart", "Change a dish's quantity by the given amount (negative removes). One restaurant per cart.",
    { dish_id: z.string(), quantity: z.number().int().min(-20).max(20).default(1), replace_cart: z.boolean().default(false) }, cart,
    (a) => shop.addToCart(u, a.dish_id, a.quantity, a.replace_cart));
  tool("view_cart", "Show the cart.", {}, cart, () => shop.viewCart(u));
  tool("preview_order", "Preview the cart and get a confirmation id. Show this to the user and wait for a yes before place_order.", {},
    { ...cart, confirmation_id: z.string(), expires_at: z.string() }, () => shop.preview(u));
  tool("place_order", "Place the previewed order, only after the user says yes. Set the extra flags only after the user separately agrees.",
    { confirmation_id: z.string().uuid(), confirm_high_value: z.boolean().default(false), confirm_over_budget: z.boolean().default(false) }, status,
    (a) => shop.placeOrder(u, a.confirmation_id, a.confirm_high_value, a.confirm_over_budget));
  tool("track_order", "Current status of an order.", { order_id: z.string().uuid() }, status, (a) => shop.track(u, a.order_id));
  tool("cancel_order", "Cancel an order that is PLACED or ACCEPTED.", { order_id: z.string().uuid() }, status, (a) => shop.cancel(u, a.order_id));
  return s;
}

async function handle(req: Request) {
  const u = await userFromRequest(req);
  if (!u) return Response.json({ error: "missing or invalid bearer token" }, { status: 401 });
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server(u).connect(transport);
  return transport.handleRequest(req);
}
export { handle as GET, handle as POST, handle as DELETE };
