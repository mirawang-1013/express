

'use strict';



var finalhandler = require('finalhandler');
var debug = require('debug')('express:application');
var View = require('./view');
var http = require('node:http');
var methods = require('./utils').methods;
var compileETag = require('./utils').compileETag;
var compileQueryParser = require('./utils').compileQueryParser;
var compileTrust = require('./utils').compileTrust;
var resolve = require('node:path').resolve;
var once = require('once')
var Router = require('router');



var slice = Array.prototype.slice;
var flatten = Array.prototype.flat;



var app = exports = module.exports = {};



var trustProxyDefaultSymbol = '@@symbol:trust_proxy_default';



/**
 * Initialize the Express application.
 * Sets up default configuration, cache, engines, and router.
 * 
 * @private
 */
app.init = function init() {
  var router = null;

  this.cache = Object.create(null);
  this.engines = Object.create(null);
  this.settings = Object.create(null);

  this.defaultConfiguration();

  
  Object.defineProperty(this, 'router', {
    configurable: true,
    enumerable: true,
    get: function getrouter() {
      if (router === null) {
        router = new Router({
          caseSensitive: this.enabled('case sensitive routing'),
          strict: this.enabled('strict routing')
        });
      }

      return router;
    }
  });
};



/**
 * Set up default configuration for the Express application.
 * Configures environment-specific settings and default middleware.
 * 
 * @private
 */
app.defaultConfiguration = function defaultConfiguration() {
  var env = process.env.NODE_ENV || 'development';

  
  this.enable('x-powered-by');
  this.set('etag', 'weak');
  this.set('env', env);
  this.set('query parser', 'simple')
  this.set('subdomain offset', 2);
  this.set('trust proxy', false);

  
  Object.defineProperty(this.settings, trustProxyDefaultSymbol, {
    configurable: true,
    value: true
  });

  debug('booting in %s mode', env);

  this.on('mount', function onmount(parent) {
    
    if (this.settings[trustProxyDefaultSymbol] === true
      && typeof parent.settings['trust proxy fn'] === 'function') {
      delete this.settings['trust proxy'];
      delete this.settings['trust proxy fn'];
    }

    
    Object.setPrototypeOf(this.request, parent.request)
    Object.setPrototypeOf(this.response, parent.response)
    Object.setPrototypeOf(this.engines, parent.engines)
    Object.setPrototypeOf(this.settings, parent.settings)
  });

  
  this.locals = Object.create(null);

  
  this.mountpath = '/';

  
  this.locals.settings = this.settings;

  
  this.set('view', View);
  this.set('views', resolve('views'));
  this.set('jsonp callback name', 'callback');

  if (env === 'production') {
    this.enable('view cache');
  }
};



/**
 * Handle server requests by dispatching to the router.
 * 
 * @param {Object} req - The request object
 * @param {Object} res - The response object  
 * @param {Function} [callback] - Optional callback function
 * @public
 */
app.handle = function handle(req, res, callback) {
  
  var done = callback || finalhandler(req, res, {
    env: this.get('env'),
    onerror: logerror.bind(this)
  });

  
  if (this.enabled('x-powered-by')) {
    res.setHeader('X-Powered-By', 'Express');
  }

  
  req.res = res;
  res.req = req;

  
  Object.setPrototypeOf(req, this.request)
  Object.setPrototypeOf(res, this.response)

  
  if (!res.locals) {
    res.locals = Object.create(null);
  }

  this.router.handle(req, res, done);
};



/**
 * Use the given middleware function or mount a sub-application.
 * 
 * @param {String|Function} [path='/'] - The path for the middleware
 * @param {...Function} fn - Middleware function(s) or sub-application
 * @returns {app} Returns the app instance for chaining
 * @public
 */
app.use = function use(fn) {
  var offset = 0;
  var path = '/';

  
  
  if (typeof fn !== 'function') {
    var arg = fn;

    while (Array.isArray(arg) && arg.length !== 0) {
      arg = arg[0];
    }

    
    if (typeof arg !== 'function') {
      offset = 1;
      path = fn;
    }
  }

  var fns = flatten.call(slice.call(arguments, offset), Infinity);

  if (fns.length === 0) {
    throw new TypeError('app.use() requires a middleware function')
  }

  
  var router = this.router;

  fns.forEach(function (fn) {
    
    if (!fn || !fn.handle || !fn.set) {
      return router.use(path, fn);
    }

    debug('.use app under %s', path);
    fn.mountpath = path;
    fn.parent = this;

    
    router.use(path, function mounted_app(req, res, next) {
      var orig = req.app;
      fn.handle(req, res, function (err) {
        Object.setPrototypeOf(req, orig.request)
        Object.setPrototypeOf(res, orig.response)
        next(err);
      });
    });

    
    fn.emit('mount', this);
  }, this);

  return this;
};



/**
 * Create a new route for the given path.
 * 
 * @param {String} path - The route path
 * @returns {Route} A new Route instance
 * @public
 */
app.route = function route(path) {
  return this.router.route(path);
};



/**
 * Register a template engine callback for the given extension.
 * 
 * @param {String} ext - The file extension
 * @param {Function} fn - The template engine callback
 * @returns {app} Returns the app instance for chaining
 * @throws {Error} When callback function is not provided
 * @public
 */
app.engine = function engine(ext, fn) {
  if (typeof fn !== 'function') {
    throw new Error('callback function required');
  }

  
  var extension = ext[0] !== '.'
    ? '.' + ext
    : ext;

  
  this.engines[extension] = fn;

  return this;
};



/**
 * Map logic to route parameters.
 * 
 * @param {String|Array} name - Parameter name or array of names
 * @param {Function} fn - Callback function for the parameter
 * @returns {app} Returns the app instance for chaining
 * @public
 */
app.param = function param(name, fn) {
  if (Array.isArray(name)) {
    for (var i = 0; i < name.length; i++) {
      this.param(name[i], fn);
    }

    return this;
  }

  this.router.param(name, fn);

  return this;
};



/**
 * Assign a setting value or return the setting value.
 * 
 * @param {String} setting - The setting name
 * @param {*} [val] - The setting value
 * @returns {*} Returns the setting value when val is omitted
 * @public
 */
app.set = function set(setting, val) {
  if (arguments.length === 1) {
    
    return this.settings[setting];
  }

  debug('set "%s" to %o', setting, val);

  
  this.settings[setting] = val;

  
  switch (setting) {
    case 'etag':
      this.set('etag fn', compileETag(val));
      break;
    case 'query parser':
      this.set('query parser fn', compileQueryParser(val));
      break;
    case 'trust proxy':
      this.set('trust proxy fn', compileTrust(val));

      
      Object.defineProperty(this.settings, trustProxyDefaultSymbol, {
        configurable: true,
        value: false
      });

      break;
  }

  return this;
};



/**
 * Return the app's absolute pathname.
 * 
 * @returns {String} The absolute pathname
 * @public
 */
app.path = function path() {
  return this.parent
    ? this.parent.path() + this.mountpath
    : '';
};



/**
 * Check if setting is enabled (truthy).
 * 
 * @param {String} setting - The setting name
 * @returns {Boolean} True if setting is enabled
 * @public
 */
app.enabled = function enabled(setting) {
  return Boolean(this.set(setting));
};



/**
 * Check if setting is disabled (falsy).
 * 
 * @param {String} setting - The setting name
 * @returns {Boolean} True if setting is disabled
 * @public
 */
app.disabled = function disabled(setting) {
  return !this.set(setting);
};



/**
 * Enable a setting.
 * 
 * @param {String} setting - The setting name
 * @returns {app} Returns the app instance for chaining
 * @public
 */
app.enable = function enable(setting) {
  return this.set(setting, true);
};



/**
 * Disable a setting.
 * 
 * @param {String} setting - The setting name
 * @returns {app} Returns the app instance for chaining
 * @public
 */
app.disable = function disable(setting) {
  return this.set(setting, false);
};



methods.forEach(function (method) {
  app[method] = function (path) {
    if (method === 'get' && arguments.length === 1) {
      
      return this.set(path);
    }

    var route = this.route(path);
    route[method].apply(route, slice.call(arguments, 1));
    return this;
  };
});



/**
 * Special-cased "all" method, applying the given route path,
 * middleware, and callback to _every_ HTTP method.
 * 
 * @param {String} path - The route path
 * @param {...Function} [middleware] - Middleware functions
 * @returns {app} Returns the app instance for chaining
 * @public
 */
app.all = function all(path) {
  var route = this.route(path);
  var args = slice.call(arguments, 1);

  for (var i = 0; i < methods.length; i++) {
    route[methods[i]].apply(route, args);
  }

  return this;
};



/**
 * Render a view with the given name and options.
 * 
 * @param {String} name - The view name
 * @param {Object} [options={}] - The view options
 * @param {Function} callback - The callback function
 * @public
 */
app.render = function render(name, options, callback) {
  var cache = this.cache;
  var done = callback;
  var engines = this.engines;
  var opts = options;
  var view;

  
  if (typeof options === 'function') {
    done = options;
    opts = {};
  }

  
  var renderOptions = { ...this.locals, ...opts._locals, ...opts };

  
  if (renderOptions.cache == null) {
    renderOptions.cache = this.enabled('view cache');
  }

  
  if (renderOptions.cache) {
    view = cache[name];
  }

  
  if (!view) {
    var View = this.get('view');

    view = new View(name, {
      defaultEngine: this.get('view engine'),
      root: this.get('views'),
      engines: engines
    });

    if (!view.path) {
      var dirs = Array.isArray(view.root) && view.root.length > 1
        ? 'directories "' + view.root.slice(0, -1).join('", "') + '" or "' + view.root[view.root.length - 1] + '"'
        : 'directory "' + view.root + '"'
      var err = new Error('Failed to lookup view "' + name + '" in views ' + dirs);
      err.view = view;
      return done(err);
    }

    
    if (renderOptions.cache) {
      cache[name] = view;
    }
  }

  
  tryRender(view, renderOptions, done);
};



/**
 * Listen for connections on the given host and port.
 * This method is identical to Node's http.Server.listen().
 * 
 * @param {...*} args - Arguments passed to http.Server.listen()
 * @returns {http.Server} The HTTP server instance
 * @public
 */
app.listen = function listen() {
  var server = http.createServer(this)
  var args = Array.prototype.slice.call(arguments)
  if (typeof args[args.length - 1] === 'function') {
    var done = args[args.length - 1] = once(args[args.length - 1])
    server.once('error', done)
  }
  return server.listen.apply(server, args)
}



/**
 * Log error using console.error.
 * 
 * @param {Error} err - The error to log
 * @private
 */
function logerror(err) {
  
  if (this.get('env') !== 'test') console.error(err.stack || err.toString());
}



/**
 * Try to render a view, catching any errors.
 * 
 * @param {View} view - The view instance
 * @param {Object} options - Render options
 * @param {Function} callback - Callback function
 * @private
 */
function tryRender(view, options, callback) {
  try {
    view.render(options, callback);
  } catch (err) {
    callback(err);
  }
}
