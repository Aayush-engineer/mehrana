// Write a JSON file so a crash can never leave it half-written.
const fs = require('fs');
exports.writeJSON = (file, data) => {
  const t = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(t, JSON.stringify(data, null, 2));
  fs.renameSync(t, file);
};
