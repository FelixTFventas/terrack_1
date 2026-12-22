/** Next's internal request URL can use localhost behind its Node server.
 * Host is the browser-facing authority; ignore caller-supplied forwarded hosts.
 * Vercel/Next set forwarded proto at their trusted proxy boundary.
 */
export function requestOrigin(req:Request){
 const url=new URL(req.url),host=req.headers.get('host')||url.host;
 const protocol=req.headers.get('x-forwarded-proto')==='https'?'https:':url.protocol;
 const origin=new URL(protocol+'//'+host);
 if(origin.host!==host||origin.username||origin.password)throw new Error('Invalid request host');
 return origin.origin;
}
export function sameOrigin(req:Request){
 const origin=req.headers.get('origin');
 return req.headers.get('sec-fetch-site')!=='cross-site'&&(!origin||origin===requestOrigin(req));
}
