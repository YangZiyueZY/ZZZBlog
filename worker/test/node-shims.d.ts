/**
 * 仓库没有安装 @types/node，这里只声明测试用到的 node:test / node:assert 最小类型，
 * 让 worker/tsconfig.json 保持 "types": [] 也能独立通过类型检查。
 * 仅用于 worker/test，不影响运行时（测试由 tsx 执行）。
 */

declare module 'node:test' {
  type TestFn = () => void | Promise<void>
  const test: (name: string, fn: TestFn) => void
  export default test
}

declare module 'node:assert/strict' {
  interface StrictAssert {
    (value: unknown, message?: string): asserts value
    ok(value: unknown, message?: string): asserts value
    fail(message?: string): never
    equal(actual: unknown, expected: unknown, message?: string): void
    notEqual(actual: unknown, expected: unknown, message?: string): void
    deepEqual(actual: unknown, expected: unknown, message?: string): void
    notDeepEqual(actual: unknown, expected: unknown, message?: string): void
  }

  const assert: StrictAssert
  export default assert
}
