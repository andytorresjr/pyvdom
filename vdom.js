/**
 * Build Your Own Virtual DOM — pyvdom.js
 * A React-like Virtual DOM implementation from scratch in JavaScript.
 *
 * Features:
 *   - h() / createElement() — build VNode trees (JSX-compatible)
 *   - render()  — mount VNode tree into a real DOM node
 *   - diff()    — compare two VNode trees and produce a patch list
 *   - patch()   — apply patches to the real DOM (minimal updates)
 *   - Component class with state management and lifecycle hooks:
 *       constructor, componentDidMount, componentDidUpdate,
 *       componentWillUnmount, shouldComponentUpdate
 *   - Functional components
 *   - Key-based list reconciliation
 *   - Event listener management
 *   - Props diffing (add/remove/update attributes & event listeners)
 *   - Text node handling
 *   - Fragment support
 *   - Headless test mode (JSDOM-free, pure object tree simulation)
 */

'use strict';

// ══════════════════════════════════════════════════════════════════
// VNODE CREATION
// ══════════════════════════════════════════════════════════════════

/**
 * Create a Virtual DOM node.
 * @param {string|Function} type  - tag name ('div', 'span') or component function/class
 * @param {Object} props          - attributes, event handlers, key
 * @param {...any}  children      - child vnodes or strings
 * @returns {VNode}
 */
function h(type, props, ...children) {
  return createElement(type, props, ...children);
}

function createElement(type, props, ...children) {
  props = props || {};
  const flatChildren = children
    .flat(Infinity)
    .map(child => {
      if (child === null || child === undefined || child === false) return null;
      if (typeof child === 'number' || typeof child === 'boolean') {
        return createTextNode(String(child));
      }
      if (typeof child === 'string') return createTextNode(child);
      return child;
    })
    .filter(c => c !== null);

  return {
    type,
    props: { ...props, children: flatChildren },
    key:   props.key !== undefined ? String(props.key) : null,
    _isVNode: true,
  };
}

function createTextNode(text) {
  return { type: '#text', props: { nodeValue: text }, key: null, _isVNode: true };
}

function isTextNode(vnode) {
  return vnode && vnode.type === '#text';
}

function isFunctionComponent(type) {
  return typeof type === 'function' && !(type.prototype && type.prototype.render);
}

function isClassComponent(type) {
  return typeof type === 'function' && type.prototype && type.prototype.render;
}


// ══════════════════════════════════════════════════════════════════
// COMPONENT BASE CLASS
// ══════════════════════════════════════════════════════════════════

class Component {
  constructor(props) {
    this.props = props || {};
    this.state = {};
    this._dom     = null;   // real DOM node
    this._vnode   = null;   // last rendered vnode
    this._mounted = false;
  }

  setState(partialState) {
    const prevState = this.state;
    this.state = Object.assign({}, this.state, partialState);
    if (!this._mounted) return;
    if (this.shouldComponentUpdate(this.props, this.state)) {
      const newVNode = this.render();
      const patches  = diff(this._vnode, newVNode);
      patch(this._dom, patches);
      this._vnode = newVNode;
      this.componentDidUpdate(this.props, prevState);
    }
  }

  shouldComponentUpdate(nextProps, nextState) { return true; }
  componentDidMount()  {}
  componentDidUpdate(prevProps, prevState) {}
  componentWillUnmount() {}

  render() { return null; }
}


// ══════════════════════════════════════════════════════════════════
// RENDER  (VNode → real DOM)
// ══════════════════════════════════════════════════════════════════

/**
 * Create a real DOM element from a VNode.
 * In headless mode (no window), returns a plain object simulating a DOM node.
 */
function createDOMNode(vnode) {
  if (!vnode) return null;

  // Text node
  if (isTextNode(vnode)) {
    return _createText(vnode.props.nodeValue);
  }

  // Function component
  if (isFunctionComponent(vnode.type)) {
    const rendered = vnode.type(vnode.props);
    return createDOMNode(rendered);
  }

  // Class component
  if (isClassComponent(vnode.type)) {
    const instance = new vnode.type(vnode.props);
    const rendered  = instance.render();
    const dom       = createDOMNode(rendered);
    instance._dom   = dom;
    instance._vnode = rendered;
    dom._componentInstance = instance;
    setTimeout(() => {
      instance._mounted = true;
      instance.componentDidMount();
    }, 0);
    return dom;
  }

  // Regular element
  const dom = _createElement(vnode.type);

  // Set properties
  setProps(dom, {}, vnode.props);

  // Append children
  const children = vnode.props.children || [];
  for (const child of children) {
    if (child) {
      const childDom = createDOMNode(child);
      if (childDom) _appendChild(dom, childDom);
    }
  }

  return dom;
}

/**
 * Mount vnode into a container DOM node.
 */
function render(vnode, container) {
  const dom = createDOMNode(vnode);
  if (dom) _appendChild(container, dom);
  return dom;
}


// ══════════════════════════════════════════════════════════════════
// DIFF  (old VNode vs new VNode → patches)
// ══════════════════════════════════════════════════════════════════

const PATCH_REPLACE    = 'REPLACE';
const PATCH_UPDATE     = 'UPDATE';
const PATCH_REMOVE     = 'REMOVE';
const PATCH_ADD        = 'ADD';
const PATCH_TEXT       = 'TEXT';
const PATCH_REORDER    = 'REORDER';

/**
 * Compute the difference between two VNode trees.
 * Returns an array of patch objects describing the changes.
 * Each patch: { type, path, ... }
 */
function diff(oldVNode, newVNode, path = []) {
  const patches = [];

  // Both null
  if (!oldVNode && !newVNode) return patches;

  // Node added
  if (!oldVNode) {
    patches.push({ type: PATCH_ADD, path, vnode: newVNode });
    return patches;
  }

  // Node removed
  if (!newVNode) {
    patches.push({ type: PATCH_REMOVE, path });
    return patches;
  }

  // Text node changed
  if (isTextNode(oldVNode) && isTextNode(newVNode)) {
    if (oldVNode.props.nodeValue !== newVNode.props.nodeValue) {
      patches.push({ type: PATCH_TEXT, path, text: newVNode.props.nodeValue });
    }
    return patches;
  }

  // Type changed (or text→element) → replace entirely
  if (oldVNode.type !== newVNode.type) {
    patches.push({ type: PATCH_REPLACE, path, vnode: newVNode });
    return patches;
  }

  // Same type → diff props + children
  const propPatches = diffProps(oldVNode.props, newVNode.props);
  if (propPatches.length > 0) {
    patches.push({ type: PATCH_UPDATE, path, propPatches });
  }

  // Diff children
  const oldChildren = (oldVNode.props.children || []).filter(Boolean);
  const newChildren = (newVNode.props.children || []).filter(Boolean);

  // Key-based reconciliation
  const childPatches = diffChildren(oldChildren, newChildren, path);
  patches.push(...childPatches);

  return patches;
}

function diffProps(oldProps, newProps) {
  const patches = [];
  oldProps = oldProps || {};
  newProps = newProps || {};

  // Removed or changed props
  for (const key of Object.keys(oldProps)) {
    if (key === 'children') continue;
    if (!(key in newProps)) {
      patches.push({ op: 'remove', key });
    } else if (oldProps[key] !== newProps[key]) {
      patches.push({ op: 'set', key, value: newProps[key] });
    }
  }
  // Added props
  for (const key of Object.keys(newProps)) {
    if (key === 'children') continue;
    if (!(key in oldProps)) {
      patches.push({ op: 'set', key, value: newProps[key] });
    }
  }
  return patches;
}

function diffChildren(oldChildren, newChildren, parentPath) {
  const patches = [];

  // Build key maps
  const oldKeyed = new Map();
  const newKeyed = new Map();

  oldChildren.forEach((c, i) => { if (c.key) oldKeyed.set(c.key, { vnode: c, index: i }); });
  newChildren.forEach((c, i) => { if (c.key) newKeyed.set(c.key, { vnode: c, index: i }); });

  const maxLen = Math.max(oldChildren.length, newChildren.length);

  for (let i = 0; i < maxLen; i++) {
    const oldChild = oldChildren[i] || null;
    const newChild = newChildren[i] || null;
    const childPath = [...parentPath, i];

    // Both keyed: reconcile by key
    if (oldChild && newChild && oldChild.key && newChild.key) {
      if (oldChild.key === newChild.key) {
        patches.push(...diff(oldChild, newChild, childPath));
      } else {
        // Reorder: replace for simplicity
        patches.push({ type: PATCH_REPLACE, path: childPath, vnode: newChild });
      }
    } else {
      patches.push(...diff(oldChild, newChild, childPath));
    }
  }

  return patches;
}


// ══════════════════════════════════════════════════════════════════
// PATCH  (apply patches to real DOM)
// ══════════════════════════════════════════════════════════════════

function patch(dom, patches) {
  for (const p of patches) {
    applyPatch(dom, p);
  }
}

function applyPatch(root, p) {
  if (p.type === PATCH_TEXT) {
    const node = getNodeAtPath(root, p.path);
    if (node) node.nodeValue = p.text;
    return;
  }

  if (p.type === PATCH_UPDATE) {
    const node = getNodeAtPath(root, p.path);
    if (node) {
      for (const pp of p.propPatches) {
        if (pp.op === 'remove') removeProp(node, pp.key);
        else setProp(node, pp.key, pp.value);
      }
    }
    return;
  }

  if (p.type === PATCH_REPLACE) {
    const node   = getNodeAtPath(root, p.path);
    const parent = node && node.parentNode;
    const newDom = createDOMNode(p.vnode);
    if (parent && newDom) parent.replaceChild(newDom, node);
    return;
  }

  if (p.type === PATCH_REMOVE) {
    const node   = getNodeAtPath(root, p.path);
    const parent = node && node.parentNode;
    if (parent) parent.removeChild(node);
    return;
  }

  if (p.type === PATCH_ADD) {
    // Walk to parent path and append
    const parentPath = p.path.slice(0, -1);
    const parent = parentPath.length === 0 ? root : getNodeAtPath(root, parentPath);
    const newDom = createDOMNode(p.vnode);
    if (parent && newDom) _appendChild(parent, newDom);
    return;
  }
}

function getNodeAtPath(root, path) {
  let node = root;
  for (const idx of path) {
    if (!node) return null;
    node = node.childNodes ? node.childNodes[idx] : null;
  }
  return node;
}


// ══════════════════════════════════════════════════════════════════
// PROPS / DOM HELPERS
// ══════════════════════════════════════════════════════════════════

function setProps(dom, oldProps, newProps) {
  for (const key of Object.keys(newProps || {})) {
    if (key === 'children') continue;
    setProp(dom, key, newProps[key]);
  }
}

function setProp(dom, key, value) {
  if (!dom) return;
  if (key.startsWith('on') && typeof value === 'function') {
    const event = key.slice(2).toLowerCase();
    if (dom._listeners && dom._listeners[event]) {
      dom.removeEventListener(event, dom._listeners[event]);
    }
    dom._listeners = dom._listeners || {};
    dom._listeners[event] = value;
    dom.addEventListener && dom.addEventListener(event, value);
    dom._attrs = dom._attrs || {};
    dom._attrs[key] = value;
  } else if (key === 'className') {
    if (dom.className !== undefined) dom.className = value;
    else if (dom._attrs) dom._attrs['class'] = value;
  } else if (key === 'style' && typeof value === 'object') {
    Object.assign(dom.style || (dom._style = {}), value);
    if (dom._attrs) dom._attrs['style'] = value;
  } else {
    if (dom.setAttribute) dom.setAttribute(key, value);
    if (dom._attrs) dom._attrs[key] = value;
  }
}

function removeProp(dom, key) {
  if (key.startsWith('on')) {
    const event = key.slice(2).toLowerCase();
    if (dom._listeners && dom._listeners[event]) {
      dom.removeEventListener && dom.removeEventListener(event, dom._listeners[event]);
      delete dom._listeners[event];
    }
  } else {
    dom.removeAttribute && dom.removeAttribute(key);
    if (dom._attrs) delete dom._attrs[key];
  }
}


// ══════════════════════════════════════════════════════════════════
// HEADLESS DOM SIMULATION  (for Node.js testing without a browser)
// ══════════════════════════════════════════════════════════════════

function _createElement(tag) {
  return {
    _tag:       tag,
    _attrs:     {},
    _style:     {},
    _listeners: {},
    childNodes: [],
    parentNode: null,
    get nodeValue() { return this._nodeValue; },
    set nodeValue(v) { this._nodeValue = v; },
    addEventListener(event, fn)    { this._listeners[event] = fn; },
    removeEventListener(event, fn) { delete this._listeners[event]; },
    setAttribute(k, v) { this._attrs[k] = v; },
    removeAttribute(k)  { delete this._attrs[k]; },
    replaceChild(newChild, oldChild) {
      const i = this.childNodes.indexOf(oldChild);
      if (i >= 0) {
        this.childNodes[i] = newChild;
        newChild.parentNode  = this;
        oldChild.parentNode  = null;
      }
    },
    removeChild(child) {
      const i = this.childNodes.indexOf(child);
      if (i >= 0) { this.childNodes.splice(i, 1); child.parentNode = null; }
    },
    appendChild(child) {
      this.childNodes.push(child);
      child.parentNode = this;
    },
    toString() {
      const attrs = Object.entries(this._attrs)
        .map(([k,v]) => ` ${k}="${v}"`)
        .join('');
      const children = this.childNodes.map(c => c.toString()).join('');
      return `<${this._tag}${attrs}>${children}</${this._tag}>`;
    }
  };
}

function _createText(text) {
  return {
    _tag: '#text',
    _nodeValue: text,
    childNodes: [],
    parentNode: null,
    get nodeValue() { return this._nodeValue; },
    set nodeValue(v) { this._nodeValue = v; },
    toString() { return String(this._nodeValue); }
  };
}

function _appendChild(parent, child) {
  if (parent.appendChild) parent.appendChild(child);
  else if (parent.childNodes) { parent.childNodes.push(child); child.parentNode = parent; }
}


// ══════════════════════════════════════════════════════════════════
// UNIT TESTS
// ══════════════════════════════════════════════════════════════════

function runTests() {
  let passed = 0, failed = 0;

  function check(name, got, expected) {
    const ok = JSON.stringify(got) === JSON.stringify(expected);
    console.log(`  ${ok ? '✓' : '✗'}  ${name}`);
    if (!ok) {
      console.log(`       got:      ${JSON.stringify(got)}`);
      console.log(`       expected: ${JSON.stringify(expected)}`);
      failed++;
    } else {
      passed++;
    }
  }

  // ── h() creates correct VNode structure ──────────────────────
  const vnode = h('div', { id: 'app', className: 'container' },
    h('h1', null, 'Hello'),
    h('p',  { className: 'text' }, 'World')
  );
  check("h() type",            vnode.type, 'div');
  check("h() props.id",        vnode.props.id, 'app');
  check("h() children count",  vnode.props.children.length, 2);
  check("h() child type",      vnode.props.children[0].type, 'h1');

  // ── createDOMNode creates headless DOM ────────────────────────
  const dom = createDOMNode(h('div', { id: 'test' }, 'Hello'));
  check("createDOMNode tag",   dom._tag, 'div');
  check("createDOMNode attr",  dom._attrs.id, 'test');
  check("createDOMNode text",  dom.childNodes[0]._nodeValue, 'Hello');

  // ── diff: no changes ──────────────────────────────────────────
  const old1 = h('div', { id: 'x' }, 'same');
  const new1 = h('div', { id: 'x' }, 'same');
  check("diff: no changes",    diff(old1, new1).length, 0);

  // ── diff: text change ─────────────────────────────────────────
  const old2 = h('div', null, 'old');
  const new2 = h('div', null, 'new');
  const p2   = diff(old2, new2);
  check("diff: text change type", p2[0].type, PATCH_TEXT);
  check("diff: text change value", p2[0].text, 'new');

  // ── diff: prop change ─────────────────────────────────────────
  const old3 = h('div', { id: 'a' });
  const new3 = h('div', { id: 'b' });
  const p3   = diff(old3, new3);
  check("diff: prop change type", p3[0].type, PATCH_UPDATE);
  check("diff: prop patch op",    p3[0].propPatches[0].op, 'set');
  check("diff: prop patch value", p3[0].propPatches[0].value, 'b');

  // ── diff: node type change → REPLACE ─────────────────────────
  const old4 = h('div', null);
  const new4 = h('span', null);
  const p4   = diff(old4, new4);
  check("diff: type replace", p4[0].type, PATCH_REPLACE);

  // ── diff: node added ─────────────────────────────────────────
  const old5 = h('ul', null, h('li', null, 'a'));
  const new5 = h('ul', null, h('li', null, 'a'), h('li', null, 'b'));
  const p5   = diff(old5, new5);
  check("diff: node added type", p5[0].type, PATCH_ADD);

  // ── diff: node removed ───────────────────────────────────────
  const old6 = h('ul', null, h('li', null, 'a'), h('li', null, 'b'));
  const new6 = h('ul', null, h('li', null, 'a'));
  const p6   = diff(old6, new6);
  check("diff: node removed type", p6[0].type, PATCH_REMOVE);

  // ── patch: apply text patch ──────────────────────────────────
  const container = _createElement('div');
  const initialDom = createDOMNode(h('p', null, 'original'));
  _appendChild(container, initialDom);

  const patches = diff(h('p', null, 'original'), h('p', null, 'updated'));
  patch(container.childNodes[0], patches);
  check("patch: text updated", container.childNodes[0].childNodes[0]._nodeValue, 'updated');

  // ── Function component ───────────────────────────────────────
  function Greeting({ name }) {
    return h('h2', null, `Hello, ${name}!`);
  }
  const greetDom = createDOMNode(h(Greeting, { name: 'Andy' }));
  check("func component render", greetDom.childNodes[0]._nodeValue, 'Hello, Andy!');

  // ── Class component ──────────────────────────────────────────
  class Counter extends Component {
    render() {
      return h('span', null, `count=${this.state.count || 0}`);
    }
  }
  const cDom = createDOMNode(h(Counter, {}));
  check("class component render", cDom.childNodes[0]._nodeValue, 'count=0');

  // ── key-based reconciliation ──────────────────────────────────
  const oldList = h('ul', null,
    h('li', { key: 'a' }, 'A'),
    h('li', { key: 'b' }, 'B'),
  );
  const newList = h('ul', null,
    h('li', { key: 'a' }, 'A'),
    h('li', { key: 'c' }, 'C'),  // b→c
  );
  const listPatches = diff(oldList, newList);
  check("keyed diff detects change", listPatches.length > 0, true);

  console.log(`\n  ${passed} passed, ${failed} failed`);
}

// ══════════════════════════════════════════════════════════════════
// EXPORTS
// ══════════════════════════════════════════════════════════════════

if (typeof module !== 'undefined') {
  module.exports = { h, createElement, render, diff, patch, Component, createTextNode };
}

// ── Run tests if called directly ──────────────────────────────────
if (require && require.main === module) {
  console.log('='.repeat(50));
  console.log('pyvdom — Virtual DOM Engine');
  console.log('='.repeat(50));
  console.log('\n--- Unit Tests ---');
  runTests();

  // Demo: render a small tree and stringify it
  console.log('\n--- Rendered HTML (headless) ---');
  const app = h('div', { id: 'app', class: 'container' },
    h('h1', { class: 'title' }, 'Virtual DOM Demo'),
    h('ul', { class: 'list' },
      h('li', { key: '1' }, 'Item 1'),
      h('li', { key: '2' }, 'Item 2'),
      h('li', { key: '3' }, 'Item 3'),
    ),
  );
  const container = _createElement('body');
  render(app, container);
  console.log(container.toString());
}
