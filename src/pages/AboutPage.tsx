import React from 'react';
import { ExternalLink } from 'lucide-react';
import { BrandMark, type BrandMarkVariant } from '@/components/BrandMark';

const BRAND_ASSETS: Array<{ variant: BrandMarkVariant; label: string; href: string }> = [
  { variant: 'starwing', label: '星翼发饰 · 主标', href: '/brand/eridanus-starwing.svg' },
  { variant: 'choker', label: '立领颈环 · 徽章', href: '/brand/eridanus-choker.svg' },
  { variant: 'orbital', label: '波江星轨 · 极简', href: '/brand/eridanus-orbital.svg' },
];

export const AboutPage: React.FC = () => {
  return (
    <div className="p-4 sm:p-6 max-w-3xl mx-auto">
      <div className="m-card p-8 flex flex-col items-center text-center space-y-6">
        <img src="/eridanus.svg" alt="Eridanus" className="w-44 h-auto" />
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">Eridanus</h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>
            多协议智能机器人框架 · 兼容 Milky 1.3、OneBot v11、Telegram、Live2D、WebUI
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3 text-xs">
          <a
            href="https://eridanus-doc.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="m-btn px-5 py-2.5 font-medium inline-flex items-center gap-1.5"
          >
            <span>官方文档</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href="https://github.com/AOrbitron/Eridanus"
            target="_blank"
            rel="noopener noreferrer"
            className="m-btn-ghost px-5 py-2.5 inline-flex items-center gap-1.5"
          >
            <span>Eridanus 仓库</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="w-full pt-5 border-t space-y-3 text-xs" style={{ borderColor: 'var(--border)' }}>
          <div style={{ color: 'var(--muted)' }}>项目简化矢量徽标资产（点击可查看原始 SVG）</div>
          <div className="grid grid-cols-3 gap-3">
            {BRAND_ASSETS.map((item) => (
              <a
                key={item.variant}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="m-tile p-3 flex flex-col items-center gap-2 transition-opacity hover:opacity-85"
              >
                <BrandMark variant={item.variant} framed={false} className="w-10 h-10" alt={item.label} />
                <span className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                  {item.label}
                </span>
              </a>
            ))}
          </div>
        </div>

        <div className="w-full pt-5 border-t space-y-2 text-xs" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
          <div>Eridanus WebUI Next · React 19 · TypeScript · Vite 6 · Tailwind CSS v4</div>
          <div>支持动态协议端识别、缓存历史 WebQQ、动态 /models 切换、可视化 SQLite 编辑器、实时日志流</div>
        </div>
      </div>
    </div>
  );
};
