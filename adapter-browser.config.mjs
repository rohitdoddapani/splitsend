import base from './playwright.config.mjs';
export default {...base,testMatch:'adapter-browser.spec.mjs',webServer:{...base.webServer,command:'npm run build && node --import ./testnet-fixture.mjs server.mjs',url:'http://127.0.0.1:4176',env:{PORT:'4176',SPLITSPEND_DB:':memory:'}}};
