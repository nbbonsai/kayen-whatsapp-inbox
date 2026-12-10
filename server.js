const GRAPH_API_VERSION = "v27.0";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/" && request.method === "GET") {
      return new Response("KAYEN WhatsApp Inbox is running!", {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    if (url.pathname === "/webhook" && request.method === "GET") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");

      if (
        mode === "subscribe" &&
        env.VERIFY_TOKEN &&
        token === env.VERIFY_TOKEN &&
        challenge !== null
      ) {
        return new Response(challenge, {
          status: 200,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }

      return new Response("Forbidden", { status: 403 });
    }

    if (url.pathname === "/webhook" && request.method === "POST") {
      let payload;

      try {
        payload = await request.json();
      } catch {
        return json({ error: "Invalid JSON body" }, 400);
      }

      console.log("WhatsApp webhook event received:", JSON.stringify(payload));
      return new Response("EVENT_RECEIVED", { status: 200 });
    }

    if (url.pathname === "/send" && request.method === "POST") {
      if (!env.WHATSAPP_TOKEN || !env.PHONE_NUMBER_ID) {
        return json(
          { error: "WhatsApp credentials are not configured on this Worker." },
          500
        );
      }

      let body;

      try {
        body = await request.json();
      } catch {
        return json({ error: "Invalid JSON body" }, 400);
      }

      const to = typeof body.to === "string" ? body.to.trim() : "";
      const message =
        typeof body.message === "string" ? body.message.trim() : "";

      if (!to || !message) {
        return json(
          { error: 'Both "to" and "message" are required.' },
          400
        );
      }

      try {
        const response = await fetch(
          `https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              recipient_type: "individual",
              to,
              type: "text",
              text: { body: message },
            }),
          }
        );

        const responseBody = await response.text();

        return new Response(responseBody, {
          status: response.status,
          headers: {
            "Content-Type":
              response.headers.get("Content-Type") ||
              "application/json; charset=utf-8",
          },
        });
      } catch (error) {
        console.error("WhatsApp send request failed:", error);
        return json({ error: "Unable to reach the WhatsApp API." }, 502);
      }
    }

    return json({ error: "Not found" }, 404);
  },
};
