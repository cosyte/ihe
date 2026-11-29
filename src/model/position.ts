/**
 * Where a warning or an error points in a IHE cross-community exchange payload.
 *
 * `segmentIndex` counts segments from 0 in the order they appear: an index we assign to count
 * occurrences, not a number the standard assigns. A field number, where one is added, is the
 * standard's own and counts from 1.
 *
 * @example
 * ```ts
 * import type { IhePosition } from "@cosyte/ihe";
 *
 * const first: IhePosition = { segmentIndex: 0 };
 * ```
 */
export interface IhePosition {
  /** The segment, counted from 0 in the order the payload holds them. */
  readonly segmentIndex: number;
}
