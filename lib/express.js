/**
 * Express web application framework.
 * 
 * This module provides the main Express application factory function and
 * exports core Express components for building web applications and APIs.
 * 
 * @see {@link https://expressjs.com/ Express.js Documentation}
 */

'use strict';



var bodyParser = require('body-parser')
var EventEmitter = require('node:events').EventEmitter;
var mixin = require('merge-descriptors');
var proto = require('./application');
var Router = require('router');
var req = require('./request');
var res = require('./response');



exports = module.exports = createApplication;



/**
 * Create an Express application.
 * 
 * The express() function is a top-level function exported by the express module.
 * It creates a new Express application instance with middleware and routing capabilities.
 * 
 * @returns {Function} Express application instance
 * @see {@link https://expressjs.com/en/4x/api.html#express Express API Reference}
 */
function createApplication() {
  var app = function(req, res, next) {
    app.handle(req, res, next);
  };

  mixin(app, EventEmitter.prototype, false);
  mixin(app, proto, false);

  // Create request object with app reference
  app.request = Object.create(req, {
    app: { configurable: true, enumerable: true, writable: true, value: app }
  })

  // Create response object with app reference
  app.response = Object.create(res, {
    app: { configurable: true, enumerable: true, writable: true, value: app }
  })

  app.init();
  return app;
}



// Export core Express components
exports.application = proto;
exports.request = req;
exports.response = res;



// Export routing components
exports.Route = Router.Route;
exports.Router = Router;



// Export middleware functions
exports.json = bodyParser.json
exports.raw = bodyParser.raw
exports.static = require('serve-static');
exports.text = bodyParser.text
exports.urlencoded = bodyParser.urlencoded
