import assert from 'node:assert/strict'
import test from 'node:test'
import { sanitizeLinkProject } from './linkRepo.ts'

test('旧草稿加载时忽略已删除字段，保留当前需要的结构', () => {
  const record = sanitizeLinkProject({
    id: 'p1',
    draft: {
      id: 'p1',
      coverSource: { lines: [], illustration: '', ocrVersion: '1', ocrSourceUrl: 'https://example.com/cover.jpg' },
      noteContent: {
        caption: { raw: '旧说明', cleaned: '旧说明', isEmpty: false },
        images: [],
        segments: [
          {
            id: 's1',
            text: '段落',
            originalText: '段落',
            source: 'ocr',
            imageIds: ['old-image'],
            kind: 'paragraph',
            selected: true,
          },
        ],
        characters: [],
        source: {
          url: 'https://example.com/note',
          title: '旧标题',
          author: '',
          tags: [],
          imageCount: 0,
          noteType: 'image',
        },
        style: { style: '旧画风', palette: '', props: [], atmosphere: '' },
        structure: {
          contentType: 'other',
          sections: [{ id: 'section-1', title: '章节', segmentIds: ['s1'], imageIds: ['old-image'] }],
          keyPoints: [],
          quotes: [],
          cta: '',
          delivery: { recommended: 'verbatim', estimatedPages: 1 },
        },
        quality: { chars: 2, sentences: 1, ocrCoverage: 0, warnings: [], usable: true },
      },
    },
  })

  assert.ok(record)
  assert.equal(record.draft.coverSource?.ocrSourceUrl, undefined)
  const content = record.draft.noteContent
  assert.ok(content)
  assert.equal('source' in content, false)
  assert.equal('style' in content, false)
  assert.equal('raw' in content.caption, false)
  assert.equal('isEmpty' in content.caption, false)
  assert.equal(content.caption.cleaned, '旧说明')
  assert.equal('originalText' in content.segments[0], false)
  assert.equal('imageIds' in content.segments[0], false)
  assert.equal(content.segments[0].text, '段落')
  assert.deepEqual(content.structure.sections[0].imageIds, ['old-image'])
})
