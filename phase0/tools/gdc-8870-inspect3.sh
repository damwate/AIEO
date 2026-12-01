root=/home/yotin/migration-221
echo "== build.sh =="
cat "$root/core-releases/7c825006/build.sh"
echo "== compose.json services/images =="
python3 -c "
import json
c=json.load(open('$root/garden/compose.json'))
for name,s in sorted(c.get('services',{}).items()):
    print(name, '->', s.get('image'), '| pull_policy:', s.get('pull_policy'), '| ports:', s.get('ports'))
print('project name:', c.get('name'))
"
echo "== src/.env in release tree? =="
ls -la "$root/core-releases/7c825006/src/.env" 2>/dev/null || echo "no .env in release src"
echo "== compose version field =="
python3 -c "import json; c=json.load(open('$root/garden/compose.json')); print(c.get('version'))"
