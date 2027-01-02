'use strict';

const { VisualMemoryService, createVisualMemoryService, bytesFrom, cosineSimilarity } = require('./service');
const { PhotoMemory, dateFromName, slugifyTitle } = require('./photos');
const { FaceStore } = require('./faces');
const photoCodec = require('./photo-codec');

module.exports = {
  VisualMemoryService,
  createVisualMemoryService,
  bytesFrom,
  cosineSimilarity,
  PhotoMemory,
  FaceStore,
  dateFromName,
  slugifyTitle,
  ...photoCodec,
};
