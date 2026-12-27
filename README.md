# Eridanus WebUI Next

Modern monochrome WebUI for [Eridanus](https://github.com/AOrbitron/Eridanus) built with React 19, TypeScript, Vite 6, Tailwind CSS v4, and Zustand.

## Development

```bash
npm install
npm run dev
```

Dev server proxies `/api` and `/live2dchat` to `http://127.0.0.1:5007`.

## Build

```bash
npm run build
```

Copy `dist/` into `Eridanus/web/dist/` for Flask `:5007` hosting.
