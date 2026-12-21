import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createO0TransportConfig,readO0Env} from './config.mjs';

test('documented Render settings resolve the assigned HTTPS origin on first startup',()=>{
  const env={PORT:'10000',O0_BIND_HOST:'0.0.0.0',O0_ACCESS_TOKEN:'test-key-not-for-deployment-use',
    RENDER_SERVICE_TYPE:'web',RENDER_EXTERNAL_URL:'https://assigned.example'};
  const config=createO0TransportConfig(readO0Env(env));
  assert.equal(config.mode,'external');
  assert.equal(config.port,10000);
  assert.equal(config.acceptsHost('assigned.example',10000),true);
  assert.equal(config.acceptsHost('not-assigned.example',10000),false);
  assert.equal(config.acceptsTlsIngress(false,'https'),true);
  assert.equal(config.acceptsTlsIngress(false,'http'),false);
  assert.equal(readO0Env({...env,O0_PUBLIC_ORIGIN:'https://owned.example'}).publicOrigin,'https://owned.example');
  assert.throws(()=>readO0Env({...env,O0_ACCESS_TOKEN:undefined}),/ACCESS_TOKEN/);
  assert.throws(()=>readO0Env({...env,RENDER_EXTERNAL_URL:'http://assigned.example'}),/HTTPS/);
  assert.throws(()=>readO0Env({...env,RENDER_SERVICE_TYPE:'worker'}),/PUBLIC_ORIGIN/);
  assert.throws(()=>readO0Env({...env,O0_PUBLIC_ORIGIN:''}),/PUBLIC_ORIGIN/);
});

test('provider metadata alone cannot change the loopback default',()=>{
  const settings=readO0Env({RENDER_SERVICE_TYPE:'web',RENDER_EXTERNAL_URL:'https://assigned.example'});
  assert.equal(settings.bindHost,'127.0.0.1');
  assert.equal(settings.publicOrigin,'');
});
