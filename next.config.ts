import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir:process.env.TERRACK_TEST_BUILD==='1'?'.next-test':'.next',
  serverExternalPackages:['postgres'],
  async headers(){
    return [
      {source:'/(.*)',headers:[
        {key:'X-Content-Type-Options',value:'nosniff'},
        {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
        {key:'X-Frame-Options',value:'DENY'},
      ]},
      {source:'/sw.js',headers:[{key:'Cache-Control',value:'no-cache, no-store, must-revalidate'}]},
      {source:'/auth/:path*',headers:[{key:'Cache-Control',value:'private, no-store'},{key:'Referrer-Policy',value:'no-referrer'}]},
    ];
  },
};

export default nextConfig;
