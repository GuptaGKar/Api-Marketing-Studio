import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkClaims, findAmounts } from '../server/claimCheck.ts';
import { content, product } from './helpers.ts';

const check = (over: Record<string, unknown>, approved = '') => checkClaims(content(over) as never, [product()] as never, approved);

test('reads prices in every common form', () => {
  assert.deepEqual(findAmounts('₹475, Rs. 1,250 aur 99 rupaye'), [475, 1250, 99]);
  assert.deepEqual(findAmounts('सिर्फ ४७५ रुपये'), [475]);
  assert.deepEqual(findAmounts('10 kg atta, 4+1 pack'), []);
});

test('catalogue price, MRP and saving are allowed', () => {
  assert.deepEqual(check({ caption: 'Atta ₹475, MRP ₹495, bachat ₹20' }), []);
});

test('a price that is not in the catalogue is caught, in any language', () => {
  assert.match(check({ caption: 'Atta sirf ₹399' })[0], /₹399/);
  assert.match(check({ caption: 'आटा सिर्फ ३९९ रुपये' })[0], /₹399/);
  assert.match(check({ caption: 'आटा चार सौ रुपये में' })[0], /words/);
});

test('promises need the owner\'s confirmation', () => {
  for (const claim of ['Free delivery!', 'मुफ्त डिलीवरी', '30 minute mein delivery', '20% off', 'No. 1 shop', '100% guarantee', 'सबसे सस्ता']) {
    assert.ok(check({ caption: claim }).length > 0, claim);
  }
  assert.deepEqual(check({ caption: 'Free delivery above ₹299' }, 'Offer: Free delivery above ₹299'), []);
});

test('words in a product\'s own name are not our claim', () => {
  const soap = product({ name: 'Dettol Soap Pack 4+1 Free' });
  assert.deepEqual(checkClaims(content({ caption: 'Dettol 4+1 Free pack ₹475' }) as never, [soap] as never, ''), []);
});
