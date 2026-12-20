## What changed

<!-- A few sentences about the change and why it is needed. -->

## Related issue

<!-- Link the issue, for example: Closes #12 -->

## Type of change

- [ ] New or changed component
- [ ] Bug fix
- [ ] Documentation
- [ ] Tests or tooling
- [ ] Other

## Component checklist

Complete this section only when the pull request adds or changes a component.

- [ ] A component proposal issue was opened and is linked above (new components only)
- [ ] It follows ARCHITECTURE.md: public fields are properties, public methods are actions, actions never return values to other components, helpers and state are `#private`
- [ ] It lives in `languages/typescript/src/components/<name>/` with `component.json`, `index.ts`, and `index.test.ts`
- [ ] It is registered in `languages/typescript/src/catalog.ts`
- [ ] Components that implement an interface run its shared conformance tests
- [ ] A reused component was refactored in place, not copied into a variant (see "One module, one code" in ARCHITECTURE.md)

## Checks

- [ ] `npm test` passes
- [ ] `npm run catalog:validate` passes
- [ ] I read CONTRIBUTING.md
