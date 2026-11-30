import { ArrowRight, BookUser, Layers, Sparkles, Wand2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge, EmptyState } from '@/components/ui'
import { describeEndpoint, ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { APP_NAME } from '@/lib/env'

export function HomePage() {
  const image = ENDPOINTS.image
  const text = ENDPOINTS.text
  const imageConfigured = isEndpointConfigured(image)
  const textConfigured = isEndpointConfigured(text)

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-6 py-10">
      <header className="space-y-2">
        <Badge tone="accent">骨架阶段</Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{APP_NAME}</h1>
        <p className="max-w-xl text-sm leading-6 text-ink-2">
          工程地基已经就位：布局、视觉、路由、状态层、env 端点、技能运行页、角色卡资产库和生图工具。业务模块按 feature
          逐个接入，不急着搬旧代码。
        </p>
      </header>

      <section className="space-y-2 rounded-xl border border-line bg-panel px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge tone={imageConfigured ? 'success' : 'warn'}>{imageConfigured ? 'env 已配置' : 'env 未配置'}</Badge>
          <span className="max-w-52 truncate text-ink-2">{describeEndpoint(image.baseUrl)}</span>
          <span className="text-ink-3">·</span>
          <span className="max-w-40 truncate text-ink-2">{image.model || '未填写图片模型'}</span>
          <span className="text-ink-3">·</span>
          <span className={textConfigured ? 'text-ink-2' : 'text-warn'}>文本：{text.model || '未配置'}</span>
        </div>
        <p className="text-[11px] leading-5 text-ink-3">
          端点和 Key 只在 .env 配置，页面不可编辑；开发/预览代理会把 Key 注入上游请求。
        </p>
      </section>

      <EmptyState
        icon={<Sparkles className="h-8 w-8" />}
        title="技能、角色卡与生图工具已可用"
        description="skills/ 下的项目 skill 通过 VITE_TEXT_* 端点运行；角色卡存在浏览器 IndexedDB；生图工具把长文拆成五层脚本，两格一页导出 1080×1440。任务队列、产品图层与批量导出不在这步。"
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link
              to="/characters"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-medium text-on-accent transition-opacity hover:opacity-90"
            >
              <BookUser className="h-4 w-4" />
              打开角色卡
            </Link>
            <Link
              to="/image"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-4 text-[13px] font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink"
            >
              <Wand2 className="h-4 w-4" />
              打开生图
            </Link>
            <Link
              to="/skills"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-4 text-[13px] font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink"
            >
              打开技能
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        }
      />

      <section className="grid gap-3 sm:grid-cols-2">
        <article className="rounded-xl border border-line bg-panel p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-ink">
            <Layers className="h-4 w-4 text-accent" />
            已就绪
          </div>
          <ul className="mt-2 space-y-1 text-xs leading-5 text-ink-2">
            <li>Vite + React 19 + TypeScript strict</li>
            <li>摄影纸配色 token（单一浅色）</li>
            <li>技能运行页与角色卡资产库</li>
            <li>生图：五层脚本 + 两格画布 + PNG 导出</li>
            <li>IndexedDB v2：角色卡、参考图与生图草稿</li>
          </ul>
        </article>

        <article className="rounded-xl border border-line bg-panel p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-ink">
            <Sparkles className="h-4 w-4 text-accent" />
            下一步
          </div>
          <ul className="mt-2 space-y-1 text-xs leading-5 text-ink-2">
            <li>产品图层与多页批量导出</li>
            <li>任务队列与生成历史</li>
            <li>测试框架等业务稳定后补</li>
          </ul>
        </article>
      </section>
    </div>
  )
}
