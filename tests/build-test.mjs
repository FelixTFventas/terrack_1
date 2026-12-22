import {spawn} from 'node:child_process';
// A separate output directory prevents embedding real project configuration in
// browser tests or accidentally running integration tests against production.
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','build'],{
 stdio:'inherit',env:{...process.env,TERRACK_TEST_BUILD:'1',
  NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_test',
  NEXT_PUBLIC_SITE_URL:'http://127.0.0.1:5173',DATABASE_URL:'',
 },
});
child.once('exit',code=>{process.exitCode=code||0;});
