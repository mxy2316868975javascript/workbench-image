import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useImageViewer } from '@/components/image-viewer'
import { listCharacters } from '@/lib/characters'
import { type ComicDraft, parseTitle } from '@/lib/comic'
import { loadComicDraft } from '@/lib/db/comicDraft'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import './darkroom.css'

const sample = new URL(`${import.meta.env.BASE_URL}last-train.svg`, document.baseURI).href

export function HomePage() {
  const viewer = useImageViewer()
  const [draft, setDraft] = useState<ComicDraft | null>(null)
  const [characters, setCharacters] = useState<number | null>(null)
  useEffect(() => {
    let active = true
    void loadComicDraft().then((value) => {
      if (active) setDraft(value)
    })
    listCharacters()
      .then((cards) => {
        if (active) setCharacters(cards.filter((card) => !card.archived).length)
      })
      .catch((error) => console.warn('[工作台] 无法读取角色数量', error))
    return () => {
      active = false
    }
  }, [])

  const page = draft?.pages.find((item) => item.panels.some((panel) => panel.selectedImage))
  const pageNumber = draft && page ? draft.pages.indexOf(page) + 1 : 1
  const hasWork = Boolean(
    draft &&
      (draft.script.source.trim() ||
        draft.script.brief ||
        draft.script.beats.length ||
        draft.script.pagePlan.length ||
        draft.script.storyboard.length ||
        draft.pages.some((item) =>
          item.panels.some((panel) => panel.title.trim() || panel.scene.trim() || panel.selectedImage),
        )),
  )
  const title = page
    ? draft?.script.pagePlan.find((item) => item.id === page.id)?.title || `第 ${pageNumber} 页`
    : '末班车'
  const missing = [!isEndpointConfigured(ENDPOINTS.text) && '文本', !isEndpointConfigured(ENDPOINTS.image) && '图片']
    .filter(Boolean)
    .join('、')
  const preview = () => {
    if (page) {
      viewer.open(
        page.panels.flatMap((panel, index) =>
          panel.selectedImage
            ? [
                {
                  id: `${page.id}-${index}`,
                  src: panel.selectedImage,
                  title: `${title} · 第 ${index + 1} 格`,
                  alt: panel.scene || `第 ${index + 1} 格画面`,
                },
              ]
            : [],
        ),
      )
    } else {
      viewer.open([
        { id: 'sample-last-train', src: sample, title: '末班车 · 示例分镜', alt: '雨中的站台与车窗上的手印' },
      ])
    }
  }

  return (
    <div className="darkroom-home">
      <figure>
        <button type="button" className="darkroom-print" onClick={preview} aria-label={`放大查看《${title}》`}>
          {page ? (
            <span className="darkroom-draft-page">
              {page.panels.map((panel, index) => (
                <span className="darkroom-frame" key={index === 0 ? 'top' : 'bottom'}>
                  {panel.selectedImage ? (
                    <img src={panel.selectedImage} alt={panel.scene || `第 ${index + 1} 格画面`} />
                  ) : (
                    <span className="darkroom-blank">第 {index + 1} 格 · 待绘</span>
                  )}
                  {panel.title && (
                    <span className="darkroom-panel-title">
                      {parseTitle(panel.title)
                        .map((line) => line.map((seg) => seg.text).join(''))
                        .join('\n')}
                    </span>
                  )}
                </span>
              ))}
            </span>
          ) : (
            <img
              className="darkroom-artwork"
              src={sample}
              width="360"
              height="480"
              alt="《末班车》：雨夜站台的远景，切到车窗上的手印。"
            />
          )}
        </button>
        <figcaption className="darkroom-caption">
          <h1>
            {title} <small>· {page ? '我的草稿' : '示例分镜'}</small>
          </h1>
          <Link className="darkroom-action" to="/image">
            {hasWork ? '继续创作' : '开始做漫画'} <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </figcaption>
      </figure>
      <nav aria-label="创作工具" className="darkroom-tools">
        <Link to="/characters">
          角色资产库 <span>{characters === null ? '' : `${characters} 张`}</span>
        </Link>
      </nav>
      {missing && <p className="darkroom-notice">{missing}模型尚未配置，仍可手动编辑。</p>}
    </div>
  )
}
