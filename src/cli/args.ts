export class UsageError extends Error {}

export type Args = { positional: string[]; flags: Map<string, string | true> };

/** `--name value` for the names in `withValue`, `--name` for those in `switches`. */
export function parseArgs(
  argv: readonly string[],
  withValue: readonly string[],
  switches: readonly string[],
): Args {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const name = arg.slice(2);
    if (switches.includes(name)) flags.set(name, true);
    else if (withValue.includes(name)) {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`--${name} needs a value`);
      flags.set(name, value);
    } else throw new UsageError(`unknown option --${name}`);
  }
  return { positional, flags };
}

export const text = (a: Args, name: string): string | undefined => {
  const v = a.flags.get(name);
  return typeof v === 'string' ? v : undefined;
};
