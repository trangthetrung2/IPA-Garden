// Road conversation is disabled. IPA pronunciation grading uses the separate /api/grade endpoint.
export function onRequest() {
  return new Response(JSON.stringify({error:"Road conversation is no longer available."}), {
    status:410,
    headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}
  });
}
