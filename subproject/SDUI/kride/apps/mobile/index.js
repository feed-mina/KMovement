// Local entry so Metro's dev-server bundle URL stays inside the project root
// (apps/mobile). `expo-router/entry` is hoisted to the workspace root node_modules;
// referencing it directly as `main` produced a `..\..\node_modules\...` bundle URL
// that fails to serve on Windows. Importing it from a local file keeps the entry
// path local while still running expo-router's registration.
//
// 성지 도착 알림은 앱 화면이 없을 때도 이 파일부터 불린다. 화면보다 먼저 할 일을 등록해 둔다.
import './src/blocks/blockAlertTask';
import 'expo-router/entry';
