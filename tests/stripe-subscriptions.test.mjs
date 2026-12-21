import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stripeMode,stripeSubscriptions} from '../backend/stripe-subscriptions.mjs';

const origin='https://preview.example.invalid';
const sandbox={
  SHIPSITE_ENVIRONMENT:'preview',STRIPE_SANDBOX_ENABLED:'true',
  STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture',
  STRIPE_MONTHLY_PRICE:'price_month',STRIPE_YEARLY_PRICE:'price_year',
  STRIPE_PORTAL_CONFIG:'bpc_fixture',OAUTH_ORIGIN:origin,DB:{}
};

test('Stripe test credentials are inactive in production or with the flag off',async()=>{
  const request=new Request(origin+'/api/pay/status');
  for(const config of [
    {SHIPSITE_ENVIRONMENT:'production'},
    {STRIPE_SANDBOX_ENABLED:'false'},
    {STRIPE_SECRET_KEY:'sk_live_fixture'},
    {STRIPE_WEBHOOK_SECRET:undefined},
    {STRIPE_YEARLY_PRICE:'price_month'}
  ]){
    const env={...sandbox,...config};
    assert.equal(stripeMode(env),null);
    assert.equal(await stripeSubscriptions(request,env),null);
  }
  assert.deepEqual(await (await stripeSubscriptions(request,sandbox)).json(),{
    keysBound:true,mode:'test',checkoutEnabled:true,
    products:[{tier:'review',amount:799,interval:'month'},{tier:'review-year',amount:4990,interval:'year'}]
  });
});

test('sandbox checkout is POST-only and requires the current origin and a session',async()=>{
  const url=origin+'/api/pay/checkout';
  assert.equal((await stripeSubscriptions(new Request(url),sandbox)).status,405);
  assert.equal((await stripeSubscriptions(new Request(url,{method:'POST'}),sandbox)).status,403);
  const anonymous=new Request(url,{method:'POST',headers:{Origin:origin,'X-Requested-With':'fetch'}});
  assert.equal((await stripeSubscriptions(anonymous,sandbox)).status,401);
  const redirect=await stripeSubscriptions(new Request(origin+'/api/pay/return'),sandbox);
  assert.equal(redirect.headers.get('Location'),'/account/?checkout=returned');
});

test('live keys are accepted only on the canonical production origin, and checkout starts closed',async()=>{
  const origin='https://vocaltuner.net';
  const env={...sandbox,SHIPSITE_ENVIRONMENT:'production',OAUTH_ORIGIN:origin,
    STRIPE_SECRET_KEY:'rk_live_fixture',STRIPE_LIVE_ENABLED:'true',STRIPE_PAYMENT_CONFIG:'pmc_fixture'};
  assert.equal(stripeMode(env),'live');
  assert.equal(stripeMode({...env,OAUTH_ORIGIN:'https://preview.example.invalid'}),null);
  assert.equal(stripeMode({...env,SHIPSITE_ENVIRONMENT:'preview'}),null);
  assert.equal(stripeMode({...env,STRIPE_SECRET_KEY:'sk_test_fixture'}),null);
  assert.equal(stripeMode({...env,STRIPE_PAYMENT_CONFIG:undefined}),null);
  const req=new Request(origin+'/api/pay/status');
  assert.equal((await (await stripeSubscriptions(req,env)).json()).checkoutEnabled,false);
  assert.equal((await (await stripeSubscriptions(req,{...env,STRIPE_CHECKOUT_ENABLED:'true'})).json()).checkoutEnabled,true);
  const unsigned=new Request(origin+'/api/pay/webhook',{method:'POST',body:'{}'});
  assert.equal((await stripeSubscriptions(unsigned,env)).status,400);
  const publicCustomer=new Request(origin+'/api/pay/customer');
  assert.equal((await stripeSubscriptions(publicCustomer,env)).status,401);
});
