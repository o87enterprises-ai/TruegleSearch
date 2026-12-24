// Collections on /feed: links people posted. The route once imported the service
// wrongly ("MediaService.list is not a function"), so this goes through the
// real service with only the database faked.
jest.mock('../db/connection', () => ({
  query: jest.fn(async (sql) => ({
    rows: /FROM community_media/.test(sql)
      ? [{ id: 1, url: 'https://youtu.be/TvMcMmjC_k8', canonical: 'c', kind: 'youtube', platform: 'YouTube', title: 'Posted clip', thumbnail: null, submitted_by: null, plays: 0 }]
      : [],
  })),
}));

const express = require('express');
const request = require('supertest');

test('a posted link shows up in the community lane', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/social', require('../routes/social'));
  const r = await request(app).post('/api/social/feed').send({ platforms: ['community'] });
  expect(r.body.errors.community).toBeNull();
  expect(r.body.platforms.community.map((p) => p.title)).toEqual(['Posted clip']);
});
