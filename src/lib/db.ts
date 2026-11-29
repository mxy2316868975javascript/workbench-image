/**
 * 数据库兼容入口。
 *
 * 真实实现按领域位于 src/lib/db/*.ts；保留此入口是为了兼容旧调用方。
 */
export { DB_NAME, DB_VERSION } from './db/core'
export type { WorkbenchDB } from './db/core'

export {
  FALLBACK_SETTINGS,
  cleanupRemovedLibraryCaches,
  getRawSettings,
  loadSettings,
  saveSettings,
} from './db/settings'

export {
  clearAllData,
  countImages,
  deleteImage,
  deleteTask,
  estimateStorage,
  getAllImages,
  getAllTasks,
  getImage,
  getImagesByTask,
  getTask,
  listTasks,
  putImage,
  putTask,
  sweepStaleImages,
} from './db/tasks-images'

export { deleteCustomTemplate, listCustomTemplates, putCustomTemplate } from './db/templates'
export { deleteKV, getKV, setKV } from './db/kv'

export {
  deleteIllustrationProject,
  getIllustrationProject,
  getRawIllustrationSettings,
  listIllustrationProjects,
  loadIllustrationSettings,
  putIllustrationProject,
  saveIllustrationSettings,
} from './db/illustration'

export {
  deleteIpAsset,
  deleteIpPhoto,
  deleteIpProject,
  getIpAsset,
  loadIpAssets,
  loadIpPhotos,
  loadIpProject,
  loadIpProjects,
  saveIpAsset,
  saveIpAssets,
  saveIpPhoto,
  saveIpProject,
  saveIpProjects,
} from './db/ip-studio'

export {
  deleteImageReverseDraft,
  deleteReverseProject,
  loadImageReverseDraft,
  loadIpLibrary,
  loadReverseProject,
  loadVisionSettings,
  saveImageReverseDraft,
  saveIpLibrary,
  saveReverseProject,
  saveVisionSettings,
} from './db/reverse'

export {
  deleteGarmentProject,
  getGarmentProject,
  listGarmentProjects,
  loadGarmentSettings,
  putGarmentProject,
  saveGarmentSettings,
} from './db/garments'

export {
  COMPOSER_DRAFT_KEY,
  deleteComposerDraft,
  getComposerDraft,
  putComposerDraft,
} from './db/drafts'

export { restoreAllData } from './db/backup-transaction'
export type { RestoreData } from './db/backup-transaction'
