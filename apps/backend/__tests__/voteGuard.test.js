const { admit, DAY_MS } = require('../services/VoteGuard');

const down = (key, extra) => ({ key, channel: 'Creator', from: 0, to: -1, ...extra });

test('one address cannot pile dislikes on a channel under made-up keys', () => {
  expect(admit('1.1.1.1', down('a'), DAY_MS).to).toBe(-1);
  for (const key of ['b', 'c', 'd', 'e']) expect(admit('1.1.1.1', down(key), DAY_MS).to).toBe(0);
  expect(admit('1.1.1.1', down('a'), DAY_MS)).toEqual({ from: -1, to: -1 }); // repeat: no change
  expect(admit('2.2.2.2', down('b'), DAY_MS).to).toBe(-1); // somebody else still counts
});

test('padding a key or channel does not make a new vote', () => {
  admit('4.4.4.4', down('a'), DAY_MS);
  expect(admit('4.4.4.4', down('a ', { channel: ' creator ' }), DAY_MS).to).toBe(-1); // same vote
  expect(admit('4.4.4.4', down('b', { channel: 'Creator  ' }), DAY_MS).to).toBe(0);
});

test('only a counted vote can be taken back, and taking it back frees the channel', () => {
  expect(admit('3.3.3.3', { key: 'z', from: -1, to: 0 }, DAY_MS)).toEqual({ from: 0, to: 0 });
  admit('3.3.3.3', down('a'), DAY_MS);
  expect(admit('3.3.3.3', { key: 'a', from: -1, to: 1 }, DAY_MS)).toEqual({ from: -1, to: 1 });
  expect(admit('3.3.3.3', down('b'), DAY_MS).to).toBe(-1);
});
