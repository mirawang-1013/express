'use strict'










var express = require('../..');
var path = require('node:path');
var redis = require('redis');

var db = redis.createClient();



var app = express();

app.use(express.static(path.join(__dirname, 'public')));



db.sadd('ferret', 'tobi');
db.sadd('ferret', 'loki');
db.sadd('ferret', 'jane');
db.sadd('cat', 'manny');
db.sadd('cat', 'luna');



app.get('/search/:query?', function(req, res, next){
  var query = req.params.query;
  db.smembers(query, function(err, vals){
    if (err) return next(err);
    res.send(vals);
  });
});



app.get('/client.js', function(req, res){
  res.sendFile(path.join(__dirname, 'client.js'));
});


if (!module.parent) {
  app.listen(3000);
  console.log('Express started on port 3000');
}
