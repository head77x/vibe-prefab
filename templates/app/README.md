# My Vibe Prefab apps

Apps built with [Vibe Prefab](https://github.com/head77x/vibe-prefab), prefabs for vibe coding. This repository started from Vibe Prefab's app template; see the framework's [building apps guide](https://github.com/head77x/vibe-prefab/blob/main/docs/building-apps.md).

- [`apps/hello`](apps/hello/) — a button and a label: each click adds one to the count. Replace it with your app.

## Run and build

You need [Node.js](https://nodejs.org/) 20 or later.

```bash
npm install
npm run typecheck
npm test
npm run hello:build   # apps/hello/dist/hello.html: open it from file://
```

## License

See [LICENSE](LICENSE). Vibe Prefab itself is licensed under the Apache License, Version 2.0; the built HTML carries its notice.
