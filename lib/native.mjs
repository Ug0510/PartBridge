import { Database } from '@relate/relate';

export function openNative(uri = ':memory:', options = {}) {
  let database = Database.open(uri, options);
  let connection = database.connect();

  return {
    query(cypher, params = {}) {
      return connection.query(cypher, params).rows;
    },
    checkpoint() {
      database.checkpoint();
    },
    close() {
      connection = undefined;
      database = undefined;
    },
  };
}
