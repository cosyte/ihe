/**
 * Where a warning or an error points in an IHE message: the character where the construct it is
 * about begins.
 *
 * `offset` counts UTF-16 code units from 0 into the decoded text, after a byte order mark: an index
 * we assign, so it starts at 0. `line` and `column` count from 1, as an editor does. A line ends at
 * a line feed, at a carriage return, or at the two together, as XML reads line ends, and `column`
 * counts UTF-16 code units from the start of the line.
 *
 * @example
 * ```ts
 * import type { IhePosition } from "@cosyte/ihe";
 *
 * const start: IhePosition = { offset: 0, line: 1, column: 1 };
 * ```
 */
export interface IhePosition {
  /** UTF-16 code units from the start of the text, counted from 0. */
  readonly offset: number;
  /** The line, counted from 1. */
  readonly line: number;
  /** UTF-16 code units from the start of the line, counted from 1. */
  readonly column: number;
}
