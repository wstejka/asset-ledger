export default {
  fetch(): Response {
    return new Response("AssetLedger preview is being configured. Please try again later.\n", {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  },
};
