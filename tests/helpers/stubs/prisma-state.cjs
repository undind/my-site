// public blog queries. Every call is appended to a shared `log` (so tests can
// assert ordering, e.g. that the row lock precedes the first read) and resolves
// whatever the current test scripted with mockImplementation /
// mockResolvedValue / mockRejectedValue. Nothing is persisted: the tests
// assert on the queries the real modules build (where, select, ordering,
// predicates), while `tests/blog/postgres/lifecycle.test.ts` covers real transactions.
const modelMethods = ["findMany", "findFirst", "findUnique", "findUniqueOrThrow", "create", "update", "updateMany", "upsert", "count", "deleteMany"];
const models = ["blogPost", "blogDraft", "blogPublication", "project", "user"];
const notMocked = (name) => () => {
  throw new Error(`${name} is not mocked in this test.`);
};

function createRecorder(name, log) {
  const recorder = (...args) => {
    recorder.calls.push(args);
    log.push({ name, args });
    return recorder.impl(...args);
  };
  recorder.calls = [];
  recorder.impl = notMocked(name);
  recorder.mockImplementation = (impl) => {
    recorder.impl = impl;
    return recorder;
  };
  recorder.mockResolvedValue = (value) => recorder.mockImplementation(() => Promise.resolve(value));
  recorder.mockRejectedValue = (error) => recorder.mockImplementation(() => Promise.reject(error));
  recorder.reset = () => {
    recorder.calls = [];
    recorder.impl = notMocked(name);
  };
  return recorder;
}

function createFake() {
  const log = [];
  const prisma = {};
  const recorders = [];
  for (const model of models) {
    prisma[model] = {};
    for (const method of modelMethods) {
      const recorder = createRecorder(`${model}.${method}`, log);
      prisma[model][method] = recorder;
      recorders.push(recorder);
    }
  }
  for (const name of ["$queryRaw", "$executeRaw", "$executeRawUnsafe", "$disconnect"]) {
    prisma[name] = createRecorder(name, log);
    recorders.push(prisma[name]);
  }
  // Interactive transactions hand the same fake to the callback; real
  // rollback behaviour is covered by the database integration test.
  const transaction = createRecorder("$transaction", log);
  transaction.reset = () => {
    transaction.calls = [];
    transaction.impl = (arg) => (typeof arg === "function" ? arg(prisma) : Promise.reject(new Error("Array transactions are not supported by the fake.")));
  };
  transaction.reset();
  prisma.$transaction = transaction;
  recorders.push(transaction);

  return {
    prisma,
    log,
    reset() {
      for (const recorder of recorders) recorder.reset();
      log.length = 0;
    },
  };
}

const fake = createFake();
module.exports = { state: { prisma: fake.prisma, log: fake.log, reset: fake.reset } };
