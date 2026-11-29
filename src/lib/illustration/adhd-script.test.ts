import { describe, expect, it, vi } from 'vitest'
import {
  ADHD_SCRIPT_SYSTEM_PROMPT,
  DEFAULT_ADHD_CARDS,
  MAX_ADHD_CARDS,
  MIN_ADHD_CARDS,
  buildAdhdUserPrompt,
  clampCardCount,
  generateAdhdDeck,
  parseAdhdDeck,
} from './adhd-script'
import { requestChatJson } from '../chat-client'

vi.mock('../chat-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../chat-client')>()
  return { ...actual, requestChatJson: vi.fn() }
})

const TEXT = { textBaseUrl: 'http://text.test/v1', textApiKey: 'k', textModel: 'm' }

describe('ADHD 行动卡脚本', () => {
  it('系统 Prompt 覆盖下一步优先、具体时间、最多 5 条、可见完成标志', () => {
    expect(ADHD_SCRIPT_SYSTEM_PROMPT).toContain('动词开头')
    expect(ADHD_SCRIPT_SYSTEM_PROMPT).toContain('2 分钟')
    expect(ADHD_SCRIPT_SYSTEM_PROMPT).toContain('带数字')
    expect(ADHD_SCRIPT_SYSTEM_PROMPT).toContain('最多 5 条')
    expect(ADHD_SCRIPT_SYSTEM_PROMPT).toContain('能看到的结果')
    expect(ADHD_SCRIPT_SYSTEM_PROMPT).toContain('不写开场白')
  })

  it('卡片数夹在 3-10 之间', () => {
    expect(clampCardCount(undefined)).toBe(DEFAULT_ADHD_CARDS)
    expect(clampCardCount(1)).toBe(MIN_ADHD_CARDS)
    expect(clampCardCount(99)).toBe(MAX_ADHD_CARDS)
    expect(clampCardCount(8)).toBe(8)
  })

  it('解析正常 JSON，保留顺序与时间估计', () => {
    const deck = parseAdhdDeck(
      JSON.stringify({
        title: '上线前最后一公里',
        nextAction: '打开终端',
        cards: [
          {
            action: '装依赖',
            timeEstimate: '约 5 分钟',
            bullets: ['打开终端', '运行 npm ci'],
            done: '依赖装好',
          },
          {
            action: '跑测试',
            timeEstimate: '约 10 分钟',
            bullets: ['运行 npm test'],
            done: '测试全绿',
          },
        ],
      }),
    )
    expect(deck.title).toBe('上线前最后一公里')
    expect(deck.nextAction).toBe('打开终端')
    expect(deck.cards).toHaveLength(2)
    expect(deck.cards[0]).toMatchObject({
      action: '装依赖',
      timeEstimate: '约 5 分钟',
      done: '依赖装好',
    })
  })

  it('兼容 markdown 围栏，并截断超过 5 条的要点', () => {
    const deck = parseAdhdDeck(
      [
        '```json',
        JSON.stringify({
          cards: [
            {
              action: '改配置',
              timeEstimate: '约 3 分钟',
              bullets: ['一', '二', '三', '四', '五', '六'],
              done: '配置生效',
            },
          ],
        }),
        '```',
      ].join('\n'),
    )
    expect(deck.cards[0].bullets).toHaveLength(5)
  })

  it('没有可用卡片时抛中文错误', () => {
    expect(() => parseAdhdDeck('{"cards":[]}')).toThrow('任何可用的行动卡')
    expect(() => parseAdhdDeck('not json')).toThrow('不是合法 JSON')
  })

  it('生成请求使用正文配图文本端点', async () => {
    vi.mocked(requestChatJson).mockResolvedValue({
      finishReason: 'stop',
      content: JSON.stringify({
        cards: [
          { action: '打开编辑器', timeEstimate: '约 2 分钟', bullets: [], done: '文件已打开' },
        ],
      }),
    })
    const deck = await generateAdhdDeck({
      textSettings: TEXT,
      sourceText: '把项目跑起来',
      title: '本地启动',
      cardCount: 5,
    })
    expect(deck.cards).toHaveLength(1)
    expect(requestChatJson).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: 'http://text.test/v1',
        apiKey: 'k',
        model: 'm',
        temperature: 0.6,
        maxTokens: 6000,
      }),
    )
    const [options] = vi.mocked(requestChatJson).mock.calls[0]
    expect(options.messages[0]).toEqual({ role: 'system', content: ADHD_SCRIPT_SYSTEM_PROMPT })
    expect(String(options.messages[1].content)).toContain('请输出 5 张行动卡')
  })

  it('输出被截断时抛错，不返回半截卡片', async () => {
    vi.mocked(requestChatJson).mockResolvedValue({ finishReason: 'length', content: '{}' })
    await expect(
      generateAdhdDeck({ textSettings: TEXT, sourceText: '目标' }),
    ).rejects.toThrow('max_tokens')
  })

  it('没有正文时直接拒绝', async () => {
    await expect(generateAdhdDeck({ textSettings: TEXT, sourceText: '   ' })).rejects.toThrow(
      '没有可用于拆行动卡的原文',
    )
  })

  it('用户 Prompt 带标题与卡片数', () => {
    const prompt = buildAdhdUserPrompt({
      sourceText: '正文',
      title: '上线',
      cardCount: 3,
    })
    expect(prompt).toContain('标题/目标：上线')
    expect(prompt).toContain('请输出 3 张行动卡')
    expect(prompt).toContain('正文')
  })
})
