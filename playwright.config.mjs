export default {
  testMatch:'demo.spec.mjs',
  use:{launchOptions:{executablePath:process.env.CHROMIUM_PATH || undefined}},
  webServer:{command:'npm start',url:'http://127.0.0.1:4174',env:{PORT:'4174',SPLITSPEND_DB:':memory:'},reuseExistingServer:false}
};
