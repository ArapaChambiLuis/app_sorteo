// Carga el codigo de la Lambda directamente desde infra/template.yaml y lo
// ejecuta con un DynamoDB en memoria. Se usa en los tests y en el servidor local.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const tpl = readFileSync(new URL('../infra/template.yaml', import.meta.url), 'utf8');
const m = tpl.match(/ZipFile: \|\n([\s\S]*?)\n\s*# END LAMBDA/);
if (!m) throw new Error('No se encontro el codigo de la Lambda en el template');
export const lambdaSource = m[1].replace(/^ {10}/gm, '');

export function createHandler({ adminKey = 'clave-local' } = {}) {
  const items = new Map();
  const cmd = (type) => class { constructor(input) { this.type = type; this.input = input; } };
  const fakeDb = {
    async send(c) {
      const i = c.input;
      if (c.type === 'Put') {
        if (i.ConditionExpression && items.has(i.Item.id)) {
          const e = new Error('exists'); e.name = 'ConditionalCheckFailedException'; throw e;
        }
        items.set(i.Item.id, structuredClone(i.Item)); return {};
      }
      if (c.type === 'Scan') return { Items: [...items.values()].map((x) => structuredClone(x)) };
      if (c.type === 'Update') { items.get(i.Key.id).ganador = i.ExpressionAttributeValues[':g']; return {}; }
      if (c.type === 'Delete') { items.delete(i.Key.id); return {}; }
      throw new Error('comando no soportado');
    },
  };
  const realRequire = createRequire(import.meta.url);
  const fakeRequire = (name) => {
    if (name === '@aws-sdk/client-dynamodb') return { DynamoDBClient: class {} };
    if (name === '@aws-sdk/lib-dynamodb') return {
      DynamoDBDocumentClient: { from: () => fakeDb },
      PutCommand: cmd('Put'), ScanCommand: cmd('Scan'), UpdateCommand: cmd('Update'), DeleteCommand: cmd('Delete'),
    };
    return realRequire(name);
  };
  const exports = {};
  const proc = { env: { TABLE: 'local', ADMIN_KEY: adminKey } };
  new Function('require', 'exports', 'process', 'Buffer', 'console', lambdaSource)(fakeRequire, exports, proc, Buffer, console);
  return { handler: exports.handler, items };
}
