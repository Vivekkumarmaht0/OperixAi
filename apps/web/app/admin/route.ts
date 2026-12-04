export function GET() {
  // Only a future platform administrator identity can authorize this route.
  return new Response("Not found.", { status: 404 });
}
