exports.handler = async function () {
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/i, "");
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || "").trim();
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    },
    body: JSON.stringify({
      supabaseUrl,
      supabaseAnonKey,
      source: supabaseUrl && supabaseAnonKey ? "netlify-env" : "unconfigured"
    })
  };
};
