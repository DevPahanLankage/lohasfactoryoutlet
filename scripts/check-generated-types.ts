import ts from "typescript";
import { mkdtemp, writeFile, rm, realpath } from "node:fs/promises";
import { join, relative, resolve, isAbsolute } from "node:path";
import { tmpdir } from "node:os";

/** Compare SQL-derived types to official CLI output without depending on formatting. */
export async function checkGeneratedTypes(
  expected: string,
  actualPath: string,
) {
  const directory = await mkdtemp(join(tmpdir(), "lohas-type-check-"));
  try {
    await writeFile(join(directory, "expected.ts"), expected);
    const path = resolve(actualPath).replaceAll("\\", "/");
    await writeFile(
      join(directory, "check.ts"),
      `
      import type { Database as Actual } from ${JSON.stringify(path)};
      import type { Database as Expected } from './expected.ts';
      type Equal<A,B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
      type Assert<T extends true> = T;
      type ActualTables = Actual['public']['Tables'];
      type ExpectedTables = Expected['public']['Tables'];
      type TableNames = Assert<Equal<keyof ActualTables, keyof ExpectedTables>>;
      type Common = keyof ActualTables & keyof ExpectedTables;
      type Shapes = { [K in Common]: Equal<Pick<ActualTables[K], 'Row'|'Insert'|'Update'>, Pick<ExpectedTables[K], 'Row'|'Insert'|'Update'>> };
      type TableShapes = Assert<Equal<Shapes[Common], true>>;
      type MismatchedTables = { [K in Common]: Shapes[K] extends true ? never : K }[Common];
      type Relationships = { [K in Common]: Equal<ActualTables[K]['Relationships'][number], ExpectedTables[K]['Relationships'][number]> };
      type ForeignKeys = Assert<Equal<Relationships[Common], true>>;
      type Enums = Assert<Equal<Actual['public']['Enums'], Expected['public']['Enums']>>;
      type ActualFunctions = Actual['public']['Functions'];
      type ExpectedFunctions = Expected['public']['Functions'];
      type FunctionNames = Assert<Equal<keyof ActualFunctions, keyof ExpectedFunctions>>;
      type NoArgs<T> = [T] extends [never] ? Record<PropertyKey, never> : T;
      type Functions = { [K in keyof ActualFunctions & keyof ExpectedFunctions]: Equal<
        { Args: NoArgs<ActualFunctions[K]['Args']>; Returns: ActualFunctions[K]['Returns'] },
        { Args: NoArgs<ExpectedFunctions[K]['Args']>; Returns: ExpectedFunctions[K]['Returns'] }
      > };
      type RpcSignatures = Assert<Equal<Functions[keyof Functions], true>>;
      type MismatchedFunctions = { [K in keyof Functions]: Functions[K] extends true ? never : K }[keyof Functions];
    `,
    );
    const program = ts.createProgram([join(directory, "check.ts")], {
      strict: true,
      exactOptionalPropertyTypes: true,
      noEmit: true,
      skipLibCheck: true,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
      allowImportingTsExtensions: true,
      types: [],
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length) {
      const checker = program.getTypeChecker();
      const source = program.getSourceFile(join(directory, "check.ts"));
      for (const node of source?.statements ?? []) {
        if (
          ts.isTypeAliasDeclaration(node) &&
          ["MismatchedTables", "MismatchedFunctions"].includes(node.name.text)
        ) {
          console.error(
            `${node.name.text}: ${checker.typeToString(checker.getTypeAtLocation(node), undefined, ts.TypeFormatFlags.InTypeAlias | ts.TypeFormatFlags.NoTruncation)}`,
          );
        }
      }
      console.error(
        ts.formatDiagnostics(diagnostics, {
          getCanonicalFileName: (name) => name,
          getCurrentDirectory: () => process.cwd(),
          getNewLine: () => "\n",
        }),
      );
      throw new Error(
        "Generated types differ from migrations; inspect table shapes, relationships, enums or RPC signatures.",
      );
    }
  } finally {
    const parent = await realpath(tmpdir()),
      target = await realpath(directory),
      child = relative(parent, target);
    if (
      child.startsWith("..") ||
      isAbsolute(child) ||
      !child.startsWith("lohas-type-check-")
    )
      throw new Error("Refusing unsafe temporary cleanup.");
    await rm(target, { recursive: true });
  }
}
