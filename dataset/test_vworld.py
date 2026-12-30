import os
import requests
key = os.environ.get("VWORLD_API_KEY", "")
query = "수원 행궁동 몽테드"
url = f"http://api.vworld.kr/req/search?service=search&request=search&type=place&format=json&query={query}&key={key}"
res = requests.get(url)
print(res.json())
