const promisify = require('util').promisify;
const mozlog = require('../log');

// Largest delay in milliseconds that Node accepts for a timer, about 24.8 days
const MAX_TIMER_DELAY = 2 ** 31 - 1;

module.exports = function(config) {
  const useMock =
    config.env === 'development' && config.redis_host === 'localhost';

  //eslint-disable-next-line security/detect-non-literal-require
  const redis = require(useMock ? 'redis-mock' : 'redis');

  var client_config = {
    host: config.redis_host,
    port: config.redis_port,
    // node_redis uses this as the timeout for a single connection attempt, but
    // also as the total time to keep reconnecting, after which the client is
    // broken for good. Set it as high as possible, so it only stops after
    // about 24.8 days of continuous outage. The OS still ends connection
    // attempts that hang.
    connect_timeout: MAX_TIMER_DELAY,
    // Always keep reconnecting, never give up
    retry_strategy: () => config.redis_retry_delay
  };
  if (config.redis_tls) {
    client_config.tls = true;
  }
  if (config.redis_user != null && config.redis_user.length > 0)
    client_config.user = config.redis_user;
  if (config.redis_password != null && config.redis_password.length > 0)
    client_config.password = config.redis_password;
  if (config.redis_db != null && config.redis_db.length > 0)
    client_config.db = config.redis_db;
  const client = redis.createClient(client_config);

  client.ttlAsync = promisify(client.ttl);
  client.hgetallAsync = promisify(client.hgetall);
  client.hgetAsync = promisify(client.hget);
  client.pingAsync = promisify(client.ping);

  if (!useMock) {
    failCommandsWhileUnavailable(client, config);
  }

  return client;
};

// While Redis is unreachable, node_redis queues commands until it reconnects.
// If Redis stays unreachable for longer than the retry time, fail all queued
// and new commands instead, so requests error out rather than hang. Queue
// commands again once the connection is back.
function failCommandsWhileUnavailable(client, config) {
  const log = mozlog('send.redis');
  // Node can't schedule a longer timer, and would fire it right away instead
  const retryTime = Math.min(config.redis_retry_time, MAX_TIMER_DELAY);
  let ready = false;
  let timer = null;

  function startTimer() {
    if (timer !== null) {
      return;
    }
    timer = setTimeout(() => {
      const aborted = client.offline_queue.length;
      log.error('unavailable', {
        message: `Redis unavailable for ${retryTime} ms, failing commands until it is back`,
        aborted
      });
      client.enable_offline_queue = false;
      client.flush_and_error(
        {
          message: 'Redis is unavailable, command aborted.',
          code: 'UNAVAILABLE'
        },
        { queues: ['offline_queue'] }
      );
    }, retryTime);
    timer.unref();
  }

  client.on('ready', () => {
    clearTimeout(timer);
    timer = null;
    ready = true;
    client.enable_offline_queue = true;
    log.info('connected', {
      message: `Connected to Redis at ${client.address}`
    });
  });

  client.on('end', () => {
    if (ready) {
      ready = false;
      log.warn('disconnected', {
        message: 'Lost connection to Redis, reconnecting'
      });
    }
    startTimer();
  });

  // Not connected yet
  startTimer();
}
