import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';
import mysql from 'mysql2/promise';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 11,
    category: 'MySQL',
    name: 'mysql',
    types: [
      '/** MySQL connection and query parameters */',
      'interface MySQLOptions {',
      '  /** MySQL host address, default localhost */',
      '  host?: string;',
      '  /** MySQL port, default 3306 */',
      '  port?: number;',
      '  /** Username */',
      '  user: string;',
      '  /** Password */',
      '  password?: string;',
      '  /** Database name */',
      '  database: string;',
      '  /** SQL statement to execute */',
      '  sql: string;',
      '  /** SELECT return row limit, default 100, max 1000 */',
      '  limit?: number;',
      '}',
    ].join('\n'),
    doc: 'Execute MySQL statements: queries (SELECT/SHOW/DESCRIBE/EXPLAIN) return plain text tables, write operations return statistics like affectedRows.',
    params: 'options: MySQLOptions',
    returns: 'Promise<string>',
  },
];

/**
 * MySQL 工具 - 执行 SQL 查询或写操作。
 * AI 直接传完整连接参数（host/port/user/password/database）+ SQL。
 * 返回纯文本表格（SELECT）或执行统计（INSERT/UPDATE/DELETE/DDL）。
 */
class MySQLTool extends Tool {
  constructor() {
    super(
      'mysql',
      'Run a MySQL statement. Pass the connection parameters (host/port/user/password/database) and sql. SELECT/SHOW/DESCRIBE/EXPLAIN return a plain-text table; write operations return affectedRows.',
      {
        type: 'object',
        properties: {
          host: { type: 'string', description: 'MySQL host, defaults to localhost' },
          port: { type: 'number', description: 'MySQL port, defaults to 3306' },
          user: { type: 'string', description: 'Username' },
          password: { type: 'string', description: 'Password' },
          database: { type: 'string', description: 'Database name' },
          sql: { type: 'string', description: 'The SQL statement to run' },
          limit: { type: 'number', description: 'Row cap for SELECT, defaults to 100, max 1000' }
        },
        required: ['user', 'database', 'sql'],
        additionalProperties: false
      },
      'mysql(options)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const {
      host = 'localhost',
      port = 3306,
      user,
      password = '',
      database,
      sql,
      limit = 100
    } = params;

    try {
      if (!user || typeof user !== 'string') {
        return ToolResult.error('user cannot be empty');
      }
      if (!database || typeof database !== 'string') {
        return ToolResult.error('database cannot be empty');
      }
      if (!sql || typeof sql !== 'string') {
        return ToolResult.error('sql cannot be empty');
      }

      const safeLimit = Math.min(Math.max(1, limit || 100), 1000);
      const startTime = Date.now();

      const connection = await mysql.createConnection({
        host,
        port: Number(port) || 3306,
        user,
        password,
        database,
        connectTimeout: 10000
      });

      try {
        const trimmedSql = sql.trim();

        // 判断是否查询类语句
        const isQuery = /^(SELECT|SHOW|DESCRIBE|DESC|EXPLAIN)\b/i.test(trimmedSql);
        // 只有 SELECT 才自动加 LIMIT；SHOW/DESCRIBE/EXPLAIN 不支持 LIMIT
        const isSelect = /^SELECT\b/i.test(trimmedSql);

        if (isQuery) {
          let finalSql = trimmedSql;
          if (isSelect && !/\bLIMIT\b/i.test(finalSql)) {
            finalSql = finalSql.replace(/;?\s*$/, '') + ' LIMIT ' + safeLimit;
          }

          const [rows, fields] = await connection.query(finalSql);

          const elapsed = Date.now() - startTime;
          const actualRows = Array.isArray(rows) ? rows.length : 0;

          // 渲染表格
          let output = '# Query succeeded (rows=' + actualRows + ', elapsed=' + elapsed + 'ms）\n\n';

          if (actualRows === 0) {
            output += '(no rows)';
          } else {
            const columns = Array.isArray(fields) ? fields.map((f: any) => f.name) : Object.keys((rows as any)[0]);
            output += renderTable(columns, rows as any[]);
          }

          return ToolResult.success(output);
        } else {
          // 写操作或 DDL
          const [result] = await connection.query(trimmedSql);

          const elapsed = Date.now() - startTime;
          const affectedRows = (result as any).affectedRows || 0;
          const insertId = (result as any).insertId || 0;
          const changedRows = (result as any).changedRows !== undefined ? (result as any).changedRows : affectedRows;

          let output = '# Statement succeeded (affectedRows=' + affectedRows + ', elapsed=' + elapsed + 'ms）';
          if (insertId > 0) {
            output += '\ninsertId: ' + insertId;
          }
          if (changedRows !== affectedRows) {
            output += '\nchangedRows: ' + changedRows;
          }

          return ToolResult.success(output);
        }
      } finally {
        await connection.end().catch(() => {});
      }
    } catch (err: any) {
      const msg = extractErrorMessage(err);
      return ToolResult.error('MySQL execution failed: ' + msg);
    }
  }
}

/**
 * 渲染纯文本表格
 */
function extractErrorMessage(err: any): string {
  if (!err) return 'Unknown error';
  if (err.errors && Array.isArray(err.errors) && err.errors.length > 0) {
    return err.errors.map((e: any) => e.message || String(e)).join('; ');
  }
  if (err.code && err.message) {
    return err.code + ': ' + err.message;
  }
  return err.message || String(err);
}

function renderTable(columns: string[], rows: any[]): string {
  const header = columns.map(String);
  const lines: string[] = [];
  lines.push('| ' + header.join(' | ') + ' |');
  lines.push('|' + header.map(() => '---').join('|') + '|');

  for (const row of rows) {
    const values = columns.map(col => {
      const v = row[col];
      if (v === null || v === undefined) return 'NULL';
      if (typeof v === 'object') return JSON.stringify(v);
      return String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ');
    });
    lines.push('| ' + values.join(' | ') + ' |');
  }

  return lines.join('\n');
}

/** JsRunner 沙箱注入：定义 globalThis.mysql。 */
export function bootstrap(__call: any): void {
  (globalThis as any).mysql = async function (options: any) {
    options = options || {};
    return await __call('mysql', options);
  };
}

export { MySQLTool, renderTable };
