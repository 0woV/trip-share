# 설정 가이드

키 3개를 `.env.local` 파일에 넣으면 끝나요. 순서대로 따라 하세요.

## 1. Supabase 프로젝트 만들기

1. <https://supabase.com/dashboard> 에 가입하고 **New project** 를 누릅니다.
2. 이름은 자유롭게, Region은 **Northeast Asia (Seoul)** 을 고릅니다.
3. Database Password는 자동 생성 후 따로 보관하세요. 이 앱에는 쓰지 않습니다.
4. 프로젝트가 준비될 때까지 기다립니다.

## 2. 테이블과 파일 보관함 만들기

1. 왼쪽 메뉴에서 **SQL Editor** 를 열고 새 쿼리를 만듭니다.
2. `supabase/schema.sql` 파일 내용을 **전부** 복사해 붙여넣고 **Run** 을 누릅니다.
3. "destructive operation" 경고가 뜨면 그대로 실행하세요. 같은 이름의 보안 규칙을 새로 고치는 부분 때문이고, 데이터는 지우지 않습니다.
4. `Success` 가 나오면 완료입니다. 테이블, 보안 규칙, `trip-files` 보관함이 한 번에 만들어집니다.

## 3. 로그인 설정 (꼭 필요)

친구가 초대 링크를 열면 회원가입이나 로그인을 하면서 바로 방에 들어옵니다. '가입 없이'를 골라 이름만 적고 들어올 수도 있습니다.

1. **Authentication > Sign In / Providers** 로 갑니다.
2. **Allow anonymous sign-ins** 를 켜고 저장합니다. (가입 없이 들어오기)
3. 바로 근처(User Signups 칸)의 **Confirm email** 을 **끄고** **Save changes** 를 누릅니다. (회원가입)

Confirm email을 켜 두면 가입할 때 확인 메일이 필요한데, Supabase 기본 메일은 프로젝트 팀원에게만, 한 시간에 2통까지만 갑니다. 그래서 친구들이 가입을 끝낼 수 없습니다.

## 4. Supabase 주소와 키 복사

| 넣을 곳 | 찾는 곳 |
|---|---|
| `VITE_SUPABASE_URL` | 프로젝트 화면 위쪽 **Connect** 버튼, `https://xxxx.supabase.co` 형태 |
| `VITE_SUPABASE_KEY` | **Settings > API Keys** 의 Publishable key, `sb_publishable_` 로 시작 |

`sb_secret_` 로 시작하는 키나 `service_role` 키는 **절대 넣지 마세요.** 모든 보안 규칙을 무시하는 키입니다.

## 5. 구글 지도 키

받아 둔 데모 키(`AIza...`)를 `VITE_GOOGLE_MAPS_KEY` 에 넣습니다.

- 데모 키는 **API마다 하루 100회**까지 무료이고, 넘으면 다음 날까지 멈춥니다. 요금은 나오지 않아요.
- 앱은 사용량을 아끼도록 만들었습니다. 검색은 버튼을 누를 때 1회, 도보·자동차 거리는 하루 동선 전체를 묶어 1회(27곳 이하)입니다. 대중교통은 구간마다 1회예요. 한 번 구한 거리는 그 기기에 30일간 저장합니다.
- 방 화면을 새로 열 때마다 지도도 1회씩 셉니다. 모두의 사용량이 합쳐져 계산돼요.
- 구글은 데모 키를 시험용으로 안내합니다. 친구들과 계속 쓰려면 [결제 계정을 연결한 일반 키](https://developers.google.com/maps/get-started)로 바꾸는 편이 좋습니다. 이때 **Maps JavaScript API, Places API (New), Routes API** 를 켜고, 키 제한에서 **웹사이트** 를 골라 내 사이트 주소만 허용하세요.

## 6. `.env.local` 에 붙여넣기

이 폴더의 `.env.local` 을 메모장으로 열어 `=` 뒤에 붙여넣고 저장합니다. 따옴표나 띄어쓰기는 넣지 않습니다.

```
VITE_GOOGLE_MAPS_KEY=AIza...
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_KEY=sb_publishable_...
```

## 7. 내 컴퓨터에서 확인

```powershell
npm run dev
```

<http://localhost:5173> 을 엽니다. 노란 "데모 모드" 안내가 사라졌으면 Supabase에 연결된 것입니다.
다른 브라우저나 시크릿 창에서 초대코드로 들어가 보면 친구 역할로 시험할 수 있어요.

## 8. 친구에게 보내려면 GitHub Pages로 배포

`localhost` 링크는 내 컴퓨터에서만 열립니다. 아래를 한 번만 해두면, 그다음부터는 코드를 올릴 때마다 사이트가 자동으로 바뀝니다.

1. **코드 올리기**: GitHub Desktop에서 **File > Add local repository** 로 이 폴더를 고르고 **Publish repository** 를 누릅니다. 이름은 `trip-share`, **Keep this code private** 은 체크를 끕니다. (무료 계정의 Pages는 공개 저장소에서만 됩니다)
2. **키 넣기**: 깃허브 저장소의 **Settings > Secrets and variables > Actions > New repository secret** 에서 3개를 하나씩 추가합니다. Name에는 `VITE_GOOGLE_MAPS_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` 를, Secret에는 `.env.local` 의 `=` 뒤 값만 넣습니다.
3. **Pages 켜기**: **Settings > Pages** 의 **Source** 를 **GitHub Actions** 로 바꿉니다.
4. **배포하기**: **Actions** 탭 > 왼쪽 **Deploy** > **Run workflow** 를 누릅니다. 맨 처음 자동 실행은 키가 없어서 빨간색으로 실패하는 것이 정상입니다.
5. 초록색이 되면 `https://깃허브아이디.github.io/trip-share/` 에서 방을 만들고 초대 링크를 보냅니다.

나중에 앱을 고치면 GitHub Desktop에서 **Commit** 후 **Push** 만 누르면 됩니다. 키를 바꾸면 Secrets를 고친 뒤 4번을 다시 하세요.

## 알아두면 좋은 점

- **회원가입은 여행을 만든 그 브라우저에서 하세요.** 쓰던 여행이 그대로 계정에 담기고, 방을 만든 사람의 권한도 유지됩니다.
- **가입하지 않으면 브라우저에만 연결됩니다.** 기기를 바꾸거나 방문 기록을 지우면 초대코드로 다시 들어와야 하고, 이때는 방을 만든 사람도 '여행 삭제'를 할 수 없습니다.
- **방장은 멤버를 내보낼 수 있습니다.** 방 위쪽 **초대** 버튼의 멤버 목록에 있습니다. 내보내면 초대코드가 새로 바뀌므로, 예전 링크를 받은 친구에게는 새 링크를 보내야 합니다. 이미 들어와 있는 친구는 그대로입니다.
- **비밀번호 찾기는 없습니다.** 잊었다면 새로 들어와 초대코드로 참여하면 일정과 파일을 다시 볼 수 있습니다.
- **Supabase 무료 요금제에는 자동 백업이 없습니다.** 꼭 필요한 티켓은 원본을 따로 보관하세요.
- **카카오톡 안에서 연 창과 크롬·사파리는 서로 다른 브라우저**입니다. 한쪽을 정해서 쓰세요.
- **초대코드를 아는 사람은 파일까지 모두 볼 수 있습니다.** 여권 사본 같은 파일은 올리지 않는 것을 권합니다.
- 파일 탭의 **나만 보기**에 넣은 파일은 서버로 보내지 않고 그 기기의 브라우저에만 저장합니다. 다른 기기에서는 안 보이고, 방문 기록을 지우면 사라지며, 따로 암호화하지는 않습니다.
- **인터넷이 필요합니다.** 비행기 안이나 로밍이 안 되는 곳에서 쓸 티켓은 '원본 열기'로 미리 저장해 두세요.
- Supabase 무료 프로젝트는 일주일 동안 쓰지 않으면 일시 정지됩니다. 여행 전에 대시보드에서 상태를 확인하세요.
- 나라마다 구글이 주는 경로가 다릅니다. 테스트에서 **도쿄는 도보·자동차**, **서울은 대중교통**만 실제 거리가 나왔습니다. 나머지는 '직선거리'라고 표시됩니다. 구글맵 앱으로 넘어가는 길찾기는 이와 별개입니다.

## 문제가 생기면

| 증상 | 확인할 것 |
|---|---|
| "익명 로그인이 꺼져 있어요" | 3번 |
| "테이블이 없어요", "장소 종류를 저장할 칸이 아직 없어요", "새 기능이 아직 없어요" | 2번을 한 번 더 실행 (데이터는 그대로) |
| "아직 회원가입을 받을 수 없어요" | 3번의 Confirm email |
| 지도에 오류 표시 | 5번 키 값, 하루 사용량 |
| 깃허브 배포가 빨간색 | Actions에서 실패한 항목을 열어 확인. 키 이름 오타(8-2)나 Pages Source 설정(8-3)이 대부분 |
| 친구가 바꾼 내용이 바로 안 보임 | Supabase **Realtime > Settings** 의 **Allow public access** 가 켜져 있는지 확인. 꺼져 있어도 창을 다시 열면 최신 내용이 보입니다 |
| `Found another Vite dev process` 오류 | 이미 켜져 있다는 뜻입니다. <http://localhost:5173> 을 그대로 열거나, 먼저 켠 창에서 Ctrl+C 로 끄고 다시 실행하세요 |
| 값을 넣었는데도 데모 모드 | 파일 이름이 `.env.local.txt` 가 아닌지 확인하고 `npm run dev` 를 다시 실행 |
