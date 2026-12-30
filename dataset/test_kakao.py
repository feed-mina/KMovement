import os
import requests
key = os.environ.get("KAKAO_REST_API_KEY", "")
query = "수원 행궁동 몽테드"
url = f"https://dapi.kakao.com/v2/local/search/keyword.json?query={query}"
headers = {"Authorization": f"KakaoAK {key}"}
res = requests.get(url, headers=headers)
print(res.json())
