import type { CharacterDraft } from './types'

/** 空库时载入的示例，来自参考文章里的两只拟人鹅。 */
export const EXAMPLE_CHARACTERS: CharacterDraft[] = [
  {
    name: '鹅叔',
    species: '白鹅拟人，双足站立',
    proportion: '头身比 1:3.5，颈长约占身高 1/3，肩窄',
    face: '宽扁橙红喙，小圆眼半睁，头顶三撮乱呆毛，无眉',
    palette: [
      { id: 'goose-father-feather', name: '羽毛', hex: '#F5F2EA' },
      { id: 'goose-father-shadow', name: '阴影', hex: '#D9D2C4' },
      { id: 'goose-father-beak', name: '喙', hex: '#E8622C' },
      { id: 'goose-father-nail', name: '指甲', hex: '#8B5FBF' },
    ],
    outfit: '绿色衬衫 #3E8E7E，紫色斜纹领带 #6B4A9E，袖子常卷起',
    markers: '紫色指甲、乱呆毛',
    lineStyle: '断续墨线、边缘毛糙，马克笔平涂带纸纹',
    style: '手绘墨水线稿，断续墨边，马克笔平涂，米白纸张颗粒，粗黑圆角分格，白底',
    locks: ['颈长', '喙形', '眼大小', '紫指甲', '绿+紫配色'],
    flexible: '表情、姿势、手里道具',
    notes: '表情基线是无奈和克制，笑也只动嘴角。',
    tags: ['拟人', '鹅', '情感漫画'],
  },
  {
    name: '鹅婶',
    species: '白鹅拟人，双足站立',
    proportion: '头身比 1:3.2，颈略短于公鹅，体态圆',
    face: '粉色蝴蝶结，长睫毛，闭眼笑，嘴角上扬',
    palette: [
      { id: 'goose-mother-feather', name: '羽毛', hex: '#F7F3EC' },
      { id: 'goose-mother-shadow', name: '阴影', hex: '#DCD3C6' },
      { id: 'goose-mother-beak', name: '喙', hex: '#E8622C' },
      { id: 'goose-mother-nail', name: '指甲', hex: '#8B5FBF' },
    ],
    outfit: '粉色针织衫 #E9A7B4，米色挎包',
    markers: '粉色蝴蝶结、紫指甲、闭眼笑',
    lineStyle: '同公鹅，断续墨线加马克笔平涂',
    style: '手绘墨水线稿，断续墨边，马克笔平涂，米白纸张颗粒，粗黑圆角分格，白底',
    locks: ['蝴蝶结位置', '闭眼笑', '紫指甲', '粉色调'],
    flexible: '表情、姿势、怀里抱的东西',
    notes: '和公鹅同框时站在右侧。',
    tags: ['拟人', '鹅', '情感漫画'],
  },
]
