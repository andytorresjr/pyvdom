# pyvdom — Build Your Own Virtual DOM

![JavaScript](https://img.shields.io/badge/JavaScript-ES2020-F7DF1E?style=flat&logo=javascript&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-14+-339933?style=flat&logo=node.js&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)
![Tests](https://img.shields.io/badge/tests-20%2F20-brightgreen)
![Build Your Own X](https://img.shields.io/badge/Build%20Your%20Own-Virtual%20DOM-blue)

A React-inspired Virtual DOM library built from scratch — `h()` hyperscript, a diffing algorithm that produces typed patch records, a `patch()` function that applies them to the real DOM, and a stateful `Component` class with lifecycle hooks.

## Features

- **`h(tag, props, ...children)`** — hyperscript factory for virtual nodes
- **`createElement(vnode)`** — mount a vnode tree to a real DOM node
- **`diff(oldVNode, newVNode)`** — structural diff producing typed patches
- **`patch(domNode, patches)`** — apply patch list to real DOM in-place
- **`Component` class** — `state`, `setState()`, `render()`, `componentDidMount`, `componentDidUpdate`
- **Typed patches**: `REPLACE`, `UPDATE` (props/attrs), `TEXT`, `ADD`, `REMOVE`

## Quick Start

```bash
node vdom.js
```

```javascript
const { h, createElement, diff, patch } = require('./vdom');

const v1 = h('div', { class: 'box' }, h('p', {}, 'Hello'));
const v2 = h('div', { class: 'box active' }, h('p', {}, 'World'));

const root = createElement(v1);
const patches = diff(v1, v2);
patch(root, patches);
// root is now: <div class="box active"><p>World</p></div>
```

## Diff Algorithm

```
diff(old, new)
  ├── old == null           → ADD patch
  ├── new == null           → REMOVE patch
  ├── different tag         → REPLACE patch
  ├── text nodes differ     → TEXT patch
  └── same tag              → UPDATE patch (changed props) + recurse children
```

## What I Learned

- Why virtual DOM diffing is O(n) when constrained to same-level comparisons (no cross-level moves)
- How React's reconciliation avoids full re-renders by producing a minimal patch set
- The role of `key` props in list diffing: stable keys prevent unnecessary REPLACE operations
- How component `setState` triggers a re-render cycle: diff previous render vs new render → patch

---

> Built as part of the [Build Your Own X](https://github.com/codecrafters-io/build-your-own-x) curriculum.
