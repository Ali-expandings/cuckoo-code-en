/**
 * [261101-ym9l98] 工具输出格式模板池（read 首行 / read 结尾 / glob 结尾）
 *
 * 只改"给人看的话"，不改 AI 依赖的结构：
 *   - read 正文的「行号: 内容」保持固定（AI 靠它解析行号）
 *   - 续读指令里的 offset= 参数名保持英文原样（AI 要照着传）
 *
 * 五套池：
 *   - read 首行·完整：{path} {total}
 *   - read 首行·部分：{path} {start} {end} {total} {rest}
 *   - read 结尾·完整：{total}
 *   - read 结尾·部分：{start} {end} {total} {next}
 *   - read 结尾·字节截断：{start} {end} {next}
 *
 * {next} = 下一段起始行号（= end + 1），用户需自行包在 offset= 里。
 */

/** 完整文件首行池的键名 */
export const READ_HEADER_FULL_KEY = 'cuckoo-read-header-full';

/** 部分读取首行池的键名 */
export const READ_HEADER_PARTIAL_KEY = 'cuckoo-read-header-partial';

/** read 结尾·完整文件的键名 */
export const READ_FOOTER_FULL_KEY = 'cuckoo-read-footer-full';

/** read 结尾·部分读取的键名 */
export const READ_FOOTER_PARTIAL_KEY = 'cuckoo-read-footer-partial';

/** read 结尾·字节截断的键名 */
export const READ_FOOTER_CAPPED_KEY = 'cuckoo-read-footer-capped';

/** glob 结尾·未截断的键名 */
export const GLOB_FOOTER_FULL_KEY = 'cuckoo-glob-footer-full';

/** glob 结尾·截断的键名 */
export const GLOB_FOOTER_TRUNCATED_KEY = 'cuckoo-glob-footer-truncated';

/** 完整文件首行默认池 */
export const DEFAULT_READ_HEADER_FULL: string[] = [
  '{path} (total {total} lines), please check:',
  '{path} (all {total} lines), look below:',
  '{path} read, total {total} lines, for your review:',
  '{path}, full text {total} lines:',
  '{path} (all {total} lines)',
  '{path} finished reading, full text {total} lines, please check:',
  '{path}, total {total} lines:',
  '{path}, total {total} lines, please check:',
  '{path} finished reading, full text {total} lines, for your review:',
  '{path} read, total {total} lines, contents as follows:',
  '{path} finished reading, total {total} lines, look below:',
  '{path} read, total {total} lines',
  '{path} read, total {total} lines:',
  '{path} finished reading, total {total} lines, all here:',
  '{path} (all {total} lines), all here:',
  '{path} read, full text {total} lines, for your review:',
  '{path} fully read, total {total} lines, please check:',
  '{path} read, full text {total} lines',
  '{path}, full text {total} lines',
  '{path}, total {total} lines, please check:',
  '{path} finished reading, total {total} lines, for your review:',
  '{path} finished reading, total {total} lines, contents as follows:',
  '{path} read, total {total} lines, for your review:',
  '{path} read, all {total} lines',
  'Finished reading {path}, {total} lines in total, see below:',
  '{path} ({total} lines in total), here they are:',
  'Finished reading {path}, {total} lines in total',
  '{path} ({total} lines in total):',
  'Finished reading {path}, {total} lines in total:',
  'Finished reading {path}, {total} lines in total, see below:',
  'Finished reading {path}, {total} lines in total, here they are:',
  'Finished reading {path}, {total} lines in total',
  'Finished reading {path}, {total} lines in total, have a look:',
  '{path} ({total} lines in total), content as follows:',
  '{path}, {total} lines in total:',
  '{path} ({total} lines in total)',
  'Finished reading {path}, {total} lines in total, please check:',
  '{path} ({total} lines in total), please check:',
  'Finished reading {path}, {total} lines in total, have a look:',
  'Finished reading {path}, {total} lines in total, have a look:',
  '{path}, {total} lines in total, have a look:',
  '{path} ({total} lines in total), see below:',
  '{path}, {total} lines in total, content as follows:',
  'Finished reading {path}, {total} lines in total, see below:',
  'Finished reading {path}, {total} lines in total',
  '{path} ({total} lines in total), have a look:',
  'Finished reading {path}, {total} lines in total, have a look:',
  'Finished reading {path}, {total} lines in total, here they are:',
  '{path} ({total} lines in total), please check:',
  '{path}, {total} lines in total, see below:',
  'Finished reading {path}, {total} lines in total, please check:',
  'Finished reading {path}, {total} lines in total, content as follows:',
  'Finished reading {path}, {total} lines in total, see below:',
  'Finished reading {path}, {total} lines in total, please check:',
  'Finished reading {path}, all {total} lines are here:',
  '{path}, a total of {total} lines, look below:',
  'Finished reading {path}, a total of {total} lines, contents are as follows:',
  '{path}, a total of {total} lines:',
  '{path} (a total of {total} lines):',
  '{path}, all {total} lines',
  'Finished reading {path}, full text {total} lines, please check:',
  'Finished reading {path}, full text {total} lines, contents are as follows:',
  '{path} (a total of {total} lines), please check:',
  '{path}, a total of {total} lines, take a look:',
  '{path} (a total of {total} lines), contents are as follows:',
  'Finished reading {path}, full text {total} lines, contents are as follows:',
  'Finished reading {path}, total {total} lines, contents are as follows:',
  'Finished reading {path}, a total of {total} lines',
  'Finished reading {path}, total {total} lines, all here:',
  'Finished reading {path}, all {total} lines, please check:',
  'Finished reading {path}, all {total} lines, contents are as follows:',
  '{path} (total {total} lines):',
  '{path}, total {total} lines, all here:',
  'Finished reading {path}, a total of {total} lines',
  'Finished reading {path}, full text {total} lines',
  'Finished reading {path}, a total of {total} lines, look below:',
  'Finished reading {path}, a total of {total} lines:',
  '{path} (a total of {total} lines), all here:',
  'Finished reading {path}, a total of {total} lines, all here:',
  '{path} (total {total} lines), take a look:',
  'Finished reading {path}, a total of {total} lines, contents are as follows:',
  'Finished reading {path}, total {total} lines, please check:',
  '{path}, a total of {total} lines, all here:',
  '{path} (a total of {total} lines), look below:',
  '{path} read complete, {total} lines in total, content as follows:',
  '{path}, {total} lines in total',
  '{path} read complete, all {total} lines, please check:',
  '{path} read complete, {total} lines in total',
  '{path} ({total} lines in total)',
  '{path} ({total} lines in total)',
  '{path} read complete, {total} lines in total, please check:',
  '{path}, {total} lines in total, please check:',
  '{path} read complete, {total} lines in total, here they are:',
  '{path} read complete, all {total} lines, see below:',
  '{path} ({total} lines in total), content as follows:',
  '{path} ({total} lines in total), here they are:',
  '{path} read complete, all {total} lines, see below:',
  '{path} read complete, all {total} lines:',
  '{path} read complete, {total} lines in total, here they are:',
  '{path} fully read, {total} lines in total, please check:',
];

/** 部分读取首行默认池 */
export const DEFAULT_READ_HEADER_PARTIAL: string[] = [
  '{path}: lines {start}-{end} ({total} lines in file, {rest} lines remaining)',
  '{path} (lines {start} to {end}, {total} lines in file, {rest} lines remaining)',
  '{path} lines {start} to {end}, {total} lines in file, {rest} lines remaining',
  '{path} this time is lines {start}-{end}, {total} lines in total, {rest} lines unread',
  '{path}: lines {start}-{end} ({total} lines in file, {rest} lines remaining)',
  '{path} this time is lines {start}-{end}, {total} lines in file, {rest} lines remaining',
  '{path} reading lines {start}-{end}, {total} lines in total, {rest} lines remaining',
  '{path} lines {start}-{end}, {total} lines in total, {rest} lines remaining',
  '{path} (lines {start} to {end}, {total} lines in total, {rest} lines remaining)',
  '{path}: lines {start}-{end} ({total} lines in total, {rest} lines remaining)',
  '{path} this time is lines {start}-{end}, {total} lines in file, {rest} lines remaining',
  '{path} (lines {start}-{end}, {total} lines in total, {rest} lines remaining)',
  '{path} lines {start}-{end}, {total} lines in total, {rest} lines remaining',
  '{path} this time is lines {start} to {end}, {total} lines in total, {rest} lines unread',
  '{path} (lines {start} to {end}, {total} total, {rest} lines unread)',
  '{path} (lines {start}-{end}, {total} total, {rest} lines unread)',
  '{path} first view lines {start}-{end}, {total} total lines, {rest} lines remaining',
  '{path}: lines {start} to {end} ({total} total, {rest} lines unread)',
  '{path} (lines {start} to {end}, {total} total lines, {rest} lines unread)',
  '{path}: lines {start}-{end} ({total} total lines, {rest} lines remaining)',
  '{path}: lines {start}-{end} ({total} total, {rest} lines remaining)',
  '{path} this time lines {start}-{end}, {total} total lines, {rest} lines unread',
  '{path}: lines {start} to {end} ({total} total lines, {rest} lines unread)',
  '{path} first view lines {start} to {end}, {total} total, {rest} lines remaining',
  '{path} first view lines {start}-{end}, {total} total, {rest} lines remaining',
  '{path} lines {start}-{end}, {total} total, {rest} lines unread',
  '{path}: lines {start} to {end} ({total} total lines, {rest} lines remaining)',
  '{path} (lines {start}-{end}, {total} total lines, {rest} lines remaining)',
  '{path} lines {start}-{end}, {total} total, {rest} lines remaining',
  '{path} reading lines {start} to {end}, {total} total lines, {rest} lines remaining',
  '{path} first view lines {start} to {end}, {total} total lines, {rest} lines remaining',
  '{path} reading lines {start} to {end}, {total} total lines, {rest} lines remaining',
  '{path}: lines {start}-{end} ({total} total lines, {rest} lines unread)',
  '{path} reading lines {start}-{end}, {total} total, {rest} lines remaining',
  '{path} this time lines {start}-{end}, {total} total lines, {rest} lines remaining',
  '{path} first view lines {start}-{end}, {total} total, {rest} lines unread',
  '{path} this time lines {start} to {end}, {total} total lines, {rest} lines remaining',
  '{path} (lines {start}-{end}, {total} total, {rest} lines unread)',
  '{path}: lines {start}-{end} ({total} total lines, {rest} lines remaining)',
  '{path} reading lines {start} to {end}, {total} total, {rest} lines remaining',
  '{path} reading lines {start}-{end}, {total} total lines, {rest} lines remaining',
  '{path} first view lines {start} to {end}, {total} total, {rest} lines remaining',
  '{path} first view lines {start}-{end}, {total} total, {rest} lines remaining',
  '{path} reading lines {start} to {end}, {total} total lines, {rest} lines remaining',
  '{path} reading lines {start} to {end}, {total} lines in total, {rest} lines remaining',
  '{path} this time lines {start} to {end}, {total} lines in total, {rest} lines left behind',
  '{path} first look at lines {start}-{end}, {total} lines in total, {rest} lines unread',
  '{path} this time lines {start}-{end}, {total} lines in total, {rest} lines unread',
  '{path} reading lines {start} to {end}, {total} lines in total, {rest} lines remaining',
  '{path} this time lines {start}-{end}, {total} lines in total, {rest} lines remaining',
  '{path} lines {start}-{end}, {total} lines in total, {rest} lines left',
  '{path} first look at lines {start} to {end}, {total} lines in total, {rest} lines unread',
  '{path} reading lines {start} to {end}, {total} lines in total, {rest} lines remaining',
  '{path} lines {start} to {end}, {total} lines in total, {rest} lines left',
  '{path} this time lines {start} to {end}, {total} lines in total, {rest} lines unread',
  '{path} (lines {start}-{end}, {total} lines in total, {rest} lines left)',
  '{path} first look at lines {start}-{end}, {total} lines in total, {rest} lines left',
  '{path} lines {start} to {end}, {total} lines in total, {rest} lines unread',
  '{path} lines {start}-{end}, {total} lines in total, {rest} lines unread',
  '{path} lines {start}-{end}, {total} lines in total, {rest} lines remaining',
  '{path} lines {start} to {end}, {total} lines in total, {rest} lines unread',
  '{path} first look at lines {start} to {end}, {total} lines in total, {rest} lines remaining',
  '{path} reading lines {start} to {end}, {total} lines in total, {rest} lines remaining',
  '{path} first look at lines {start}-{end}, {total} lines in total, {rest} lines remaining',
  '{path} reading lines {start}-{end}, {total} lines in total, {rest} lines left',
  '{path} (lines {start}-{end}, {total} lines in total, {rest} lines left)',
  '{path} (lines {start} to {end}, {total} lines in total, {rest} lines remaining)',
  '{path} this time lines {start}-{end}, {total} lines in total, {rest} lines left',
  '{path} lines {start}-{end}, {total} lines in total, {rest} lines remaining',
  '{path} lines {start} to {end}, {total} lines in total, {rest} lines unread',
  '{path} this time lines {start}-{end}, {total} lines in total, {rest} lines unread',
  '{path} lines {start}-{end}, {total} lines in total, {rest} lines remaining',
  '{path} lines {start} to {end}, {total} lines in total, {rest} lines left',
  '{path}: lines {start} to {end} ({total} lines in total, {rest} lines unread)',
  '{path} first look at lines {start} to {end}, out of {total} lines total, with {rest} lines remaining',
  '{path}: lines {start}-{end} ({total} lines total, {rest} lines remaining)',
  '{path} first look at lines {start} to {end}, {total} lines in file, {rest} lines unread',
  '{path} lines {start}-{end}, {total} lines in file, {rest} lines remaining',
  '{path} this time is lines {start}-{end}, out of {total} lines total, with {rest} lines remaining',
  '{path} (lines {start}-{end}, {total} lines total, {rest} lines remaining)',
  '{path} lines {start}-{end}, out of {total} lines total, {rest} lines remaining',
  '{path} reading lines {start} to {end}, out of {total} lines total, {rest} lines remaining',
  '{path} first look at lines {start} to {end}, out of {total} lines total, {rest} lines remaining',
  '{path} lines {start}-{end}, {total} lines total, {rest} lines remaining',
  '{path}: lines {start}-{end} ({total} lines total, {rest} lines remaining)',
  '{path} first look at lines {start}-{end}, {total} lines total, {rest} lines remaining',
  '{path} this time is lines {start}-{end}, {total} lines in file, {rest} lines remaining',
  '{path} reading lines {start} to {end}, {total} lines in file, {rest} lines remaining',
  '{path} this time is lines {start} to {end}, {total} lines in file, {rest} lines remaining',
  '{path} (lines {start}-{end}, {total} lines in file, {rest} lines remaining)',
  '{path} reading lines {start}-{end}, {total} lines in file, {rest} lines remaining',
  '{path} lines {start}-{end}, {total} lines in file, {rest} lines remaining',
  '{path} first look at lines {start}-{end}, {total} lines total, {rest} lines unread',
  '{path} lines {start}-{end}, {total} lines in file, {rest} lines remaining',
  '{path} lines {start} to {end}, {total} lines in file, {rest} lines unread',
  '{path}: lines {start}-{end} ({total} lines in file, {rest} lines remaining)',
  '{path} lines {start} to {end}, {total} lines in file, {rest} lines unread',
  '{path} lines {start} to {end}, out of {total} lines total, with {rest} lines remaining',
  '{path} (lines {start} to {end}, {total} lines total, {rest} lines remaining)',
  '{path}: lines {start}-{end} ({total} lines in file, {rest} lines unread)',
];

/** 把模板里的占位符替换为实际值（未识别的占位符原样保留） */
export function renderReadHeader(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

/** 从池里随机取一条并渲染；池为空时回退 fallback 的第一条 */
export function pickAndRender(pool: string[], fallback: string[], vars: Record<string, string | number>): string {
  const list = pool && pool.length > 0 ? pool : fallback;
  const tpl = list[Math.floor(Math.random() * list.length)] || fallback[0] || '';
  return renderReadHeader(tpl, vars);
}

/** read 结尾·完整文件默认池（{total}） */
export const DEFAULT_READ_FOOTER_FULL: string[] = [
  '(Reached end of file, {total} lines total)',
  '(Finished reading, {total} lines total)',
  '(End of text, {total} lines total)',
  '(Reached the bottom, {total} lines total)',
  '(No more, all {total} lines)',
  '(File read complete, {total} lines in total)',
  '(Reached the end, {total} lines in total)',
  '(All {total} lines of the full text are here)',
];

/** read 结尾·部分读取默认池（{start} {end} {total} {next}） */
export const DEFAULT_READ_FOOTER_PARTIAL: string[] = [
  '(Showing lines {start}-{end}, {total} lines in total; to continue reading, pass offset={next})',
  '(This time lines {start}-{end}, all {total} lines; to read further, pass offset={next})',
  '(Lines {start}-{end}, second half of the remaining {total} lines; to continue reading, pass offset={next})',
  '(Lines {start}-{end} provided (out of {total} lines); to read down, pass offset={next})',
  '(Lines {start}-{end} / {total} lines in total; next segment use offset={next})',
  '(Giving you lines {start}-{end} first, all {total} lines; to continue reading, pass offset={next})',
];

/** read 结尾·字节截断默认池（{start} {end} {next}） */
export const DEFAULT_READ_FOOTER_CAPPED: string[] = [
  '(Output limit reached, showing only lines {start}-{end}; to continue reading, pass offset={next})',
  '(This output was truncated, only lines {start}-{end}; to read further, pass offset={next})',
  '(Too much content truncated, showing up to line {end}; to continue reading, pass offset={next})',
  '(Output reached limit, only gave lines {start}-{end}; to read down, pass offset={next})',
];

/** glob 结尾·未截断默认池（{count}） */
export const DEFAULT_GLOB_FOOTER_FULL: string[] = [
  '(Found {count} files)',
  '({count} matches in total)',
  '(Found {count} files)',
  '({count} files in total)',
  '({count} results)',
  '(Found {count} files)',
  '({count} matching files in total)',
];

/** glob 结尾·截断默认池（{shown} {total}） */
export const DEFAULT_GLOB_FOOTER_TRUNCATED: string[] = [
  '(Only listed the first {shown} of {total} paths, narrow down pattern or specify path to see more)',
  '(Showing only first {shown} of {total}; narrow down pattern or specify path to see more)',
  '(Too many results, only gave the first {shown} (out of {total}); narrow down range to see more)',
  '({total} matches in total, only listed the first {shown}; narrow down pattern or specify path to see more)',
  '(Truncated: showing {shown} out of {total}; narrow down range to see more)',
  '(Too many, showing only first {shown} of {total} results; narrow down range to see more)',
  '({total} hits, showing only first {shown}, try narrowing down pattern)',
  '({total} matches is too many, giving you the first {shown} first; narrow down range to see more)',
  '(Result overflow: {total} in total, listing only first {shown}; narrow down pattern or path to see more)',
  '({shown} picked out of {total}, narrow down the range to see the rest)',
  '(Showing only the first {shown} out of {total}, narrow down the pattern to see all)',
  '({total} matches, showing first {shown}; narrow down the range to see more)',
  '(Result truncated: only {shown} given out of {total}, narrow down the range to see more)',
  '(Too many, only listing first {shown} of {total}; narrow down pattern or path to see all)',
  '({total} matched in total, only showing {shown}; try narrowing down the range)',
  '({total} results too long, only showing first {shown}; narrow down conditions to see more)',
  '(Truncated display: only first {shown} out of {total}; narrow down pattern or path to see more)',
  '(Total {total}, only listing first {shown}; narrow down search range to see the rest)',
  '({total} matches, only listing first {shown} here; narrow down the range to see more)',
  '(Too many, only gave first {shown} out of {total} results; narrow down the range to see more)',
  '(Total {total}, truncated to first {shown}; narrow down pattern or path to see all)',
  '(Result too long, {total} shown as {shown}; try narrowing down the range)',
  '({total} matches is too many, giving first {shown}; narrow down pattern or path to see more)',
  '(Truncated: {total} in total, only listing first {shown}; narrow down the range to see the rest)',
  '({total} matched, only showing first {shown}; narrow down pattern or specify path to see more)',
  '(Too many results, {total} listed as {shown}; narrow down the range to see all)',
  '(Total {total}, first look at {shown}; narrow down search range to see the rest)',
  '({total} matches, only showing {shown}; narrow down pattern or path to see more)',
  '(Truncated display of first {shown} out of {total}; narrow down the range to see all)',
  '(Too many: {total} only given first {shown}; narrow down pattern or path to see more)',
  '(Result too long, only listing first {shown} out of {total}; narrow down the range to see the rest)',
  '({total} matched in total, only showing first {shown}; try narrowing down the range)',
  '(Truncated to first {shown} out of {total}; narrow down pattern or path to see the rest)',
  '(Result truncated: only {shown} out of {total}; narrow down the range to see more)',
  '(Too many matches, {total} only listing first {shown}; narrow down the range to see all)',
  '({total} matches, only giving first {shown}; try narrowing down pattern or path)',
  '({total} in total, only showing first {shown}; narrow down search range to see the rest)',
  '(Result overwhelming: {total} only listing {shown}; narrow down the range to see more)',
  '(Truncated: only showing {shown} out of {total}; narrow down pattern or path to see others)',
  '({total} results are too many, showing only the first {shown}; narrow the scope to see more)',
  '({total} matches in total, showing first {shown}; narrow pattern or path to see the rest)',
  '(Too many, {total} total but only listed first {shown}; narrow the scope to see more)',
  '(Truncated: first {shown} of {total}; narrow the scope to view all)',
  '({total} matches, showing only first {shown}; narrow pattern or path to see more)',
  '(Results too long, showing {shown} out of {total}; narrow the scope to see more)',
  '({total} total, truncated to {shown}; narrow the search scope to see all)',
  '({total} too many, listing only first {shown}; narrow pattern or path to see more)',
  '({total} hits, showing only first {shown}; narrow scope or add path to see more)',
  '(Truncated: {total} total, showing only first {shown}; narrow scope to see all)',
  '({total} matches in total, listing only first {shown}; narrow search scope to see more)',
];

/** write 结尾·新建文件的键名 */
export const WRITE_FOOTER_CREATE_KEY = 'cuckoo-write-footer-create';

/** write 结尾·覆盖更新文件的键名 */
export const WRITE_FOOTER_UPDATE_KEY = 'cuckoo-write-footer-update';

/** write 新建文件默认池（{path}） */
export const DEFAULT_WRITE_FOOTER_CREATE: string[] = [
  'Created {path}',
  'Created: {path}',
  '{path} created',
  'File written: {path}',
  'Done, {path} created',
  'Generated {path}',
  '{path} created',
  'Written, file is at {path}',
  'Alright, {path} is built',
  '{path} is ready',
  'Successfully succeeded: {path}',
  '{path} written',
  'File built: {path}',
  'New {path} created',
  'Already built {path}',
  '{path} freshly baked',
  'Done, {path} created',
  '{path} arranged',
  'Successfully created, see {path}',
  '{path} has been generated',
  'Alright, {path} is built',
  '{path} has been built from scratch',
  'Created: {path}',
  '{path} is ready',
  'File created: {path}',
  'New file {path} is in place',
  '{path} created successfully',
  'Done, {path} has been built',
  'Created {path}',
  '{path} is prepared',
  'Built, {path}',
  '{path} has been written',
  'Successfully created {path}',
  '{path} has been written to disk',
  'New file {path} generated',
  'Newly created {path}',
  '{path} is ready now',
  'Successfully created: {path}',
  'Done! {path} is built',
  '{path} creation ready',
  'Built {path}',
  '{path} generated successfully',
  'New file written: {path}',
  'Successfully created {path}',
  '{path} creation completed',
  'Alright, {path} has been created',
  'Successfully created file: {path}',
  '{path} is ready for use',
  'Successfully wrote new file {path}',
  'Created: {path}',
];

/** write 覆盖更新默认池（{path}） */
export const DEFAULT_WRITE_FOOTER_UPDATE: string[] = [
  'Updated {path}',
  'Fixed: {path}',
  '{path} updated',
  'File overwritten: {path}',
  'Done, {path} updated',
  'Rewritten {path}',
  '{path} update complete',
  'Finished writing, file is at {path}',
];
