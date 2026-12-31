const LIST = {
    "coupang": {
        "fields": [
            {
                "key": "vendorId",
                "label": "업체코드",
                "secret": false,
                "required": true,
                "help": "A 로 시작하는 코드(WING > 판매자 정보)"
            },
            {
                "key": "vendorUserId",
                "label": "WING 아이디",
                "secret": false,
                "required": true,
                "help": "상품 등록·취소·문의 답변에 쓰입니다"
            },
            {
                "key": "accessKey",
                "label": "Access Key",
                "secret": false,
                "required": true,
                "help": "WING > 추가판매정보 > 오픈API 키 발급"
            },
            {
                "key": "secretKey",
                "label": "Secret Key",
                "secret": true,
                "required": true,
                "help": ""
            }
        ],
        "consent": false
    },
    "smartstore": {
        "fields": [
            {
                "key": "clientId",
                "label": "애플리케이션 ID",
                "secret": false,
                "required": true,
                "help": "커머스API센터 > 내 스토어 애플리케이션"
            },
            {
                "key": "clientSecret",
                "label": "애플리케이션 시크릿",
                "secret": true,
                "required": true,
                "help": "$2a$ 로 시작하는 값"
            },
            {
                "key": "accountId",
                "label": "판매자 ID",
                "secret": false,
                "required": false,
                "help": "대행사(솔루션) 애플리케이션일 때만 넣습니다. 내 스토어 키면 비워 두세요"
            }
        ],
        "consent": false
    },
    "st11": {
        "fields": [
            {
                "key": "apiKey",
                "label": "Open API Key",
                "secret": true,
                "required": true,
                "help": "11번가 OPEN API CENTER > 서비스 등록 후 발급(Seller API 승인 필요)"
            }
        ],
        "consent": false
    },
    "esm": {
        "fields": [
            {
                "key": "masterId",
                "label": "ESM 마스터 ID",
                "secret": false,
                "required": true,
                "help": "ESM Trading API 를 신청할 때 쓴 마스터 ID"
            },
            {
                "key": "secretKey",
                "label": "Secret Key",
                "secret": true,
                "required": true,
                "help": "API 신청이 승인되면 메일로 옵니다. ESM PLUS 비밀번호가 아닙니다"
            },
            {
                "key": "gmarketId",
                "label": "지마켓 판매자 ID",
                "secret": false,
                "required": false,
                "help": "비우면 지마켓에는 올리지 않습니다. 둘 가운데 하나는 넣어야 합니다"
            },
            {
                "key": "auctionId",
                "label": "옥션 판매자 ID",
                "secret": false,
                "required": false,
                "help": "비우면 옥션에는 올리지 않습니다. 둘 가운데 하나는 넣어야 합니다"
            },
            {
                "key": "gmarketUrl",
                "label": "지마켓 스토어 주소",
                "secret": false,
                "required": false,
                "help": "메모용입니다"
            },
            {
                "key": "auctionUrl",
                "label": "옥션 스토어 주소",
                "secret": false,
                "required": false,
                "help": "메모용입니다"
            }
        ],
        "sites": [
            "gmkt",
            "iac"
        ],
        "consent": false
    },
    "cafe24": {
        "fields": [
            {
                "key": "mallId",
                "label": "쇼핑몰 ID",
                "secret": false,
                "required": true,
                "help": "myshop.cafe24.com 이면 myshop"
            },
            {
                "key": "clientId",
                "label": "Client ID",
                "secret": false,
                "required": true,
                "help": "카페24 개발자센터에서 만든 앱의 인증 정보"
            },
            {
                "key": "clientSecret",
                "label": "Client Secret Key",
                "secret": true,
                "required": true,
                "help": "같은 화면에 있습니다"
            },
            {
                "key": "redirectUri",
                "label": "Redirect URI",
                "secret": false,
                "required": true,
                "value": "http://localhost:4610/",
                "help": "개발자센터 앱의 Redirect URI 에 똑같이 적어 두세요"
            },
            {
                "key": "shopNo",
                "label": "쇼핑몰 번호",
                "secret": false,
                "required": false,
                "help": "연결한 뒤 [분류 고르기]에서 고릅니다. 비우면 기본 쇼핑몰"
            },
            {
                "key": "categoryNo",
                "label": "상품 분류 번호",
                "secret": false,
                "required": false,
                "help": "연결한 뒤 [분류 고르기]에서 고릅니다"
            },
            {
                "key": "accessToken",
                "label": "accessToken",
                "secret": true,
                "required": false,
                "hidden": true
            },
            {
                "key": "refreshToken",
                "label": "refreshToken",
                "secret": true,
                "required": false,
                "hidden": true
            },
            {
                "key": "accessUntil",
                "label": "accessUntil",
                "secret": true,
                "required": false,
                "hidden": true
            }
        ],
        "consent": true
    }
};
export const MARKET_FIELDS = Object.fromEntries(Object.entries(LIST).map(([id, { fields, sites, consent }])=>[
        id,
        {
            fields,
            sellers: (c)=>[
                    Object.values(c)[0]
                ],
            ...sites && {
                sites: ()=>sites
            },
            ...consent && {
                consentUrl: true
            }
        }
    ]));
