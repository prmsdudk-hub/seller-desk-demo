import { h, fill, btn, post, toast, field, tabs, empty } from '../ui.js';
import { me } from '../session.js';
const done = ()=>location.reload();
const box = (label, help, props)=>{
    const i = h('input', {
        maxlength: 200,
        ...props
    });
    return {
        row: field(label, i, help),
        get value () {
            return i.value;
        }
    };
};
const card = (title, sub, ...kids)=>h('div.card.col.auth', h('h1', title), sub && h('p.muted', sub), kids);
const form = (label, run, ...rows)=>{
    const go = btn(label, run, 'primary big');
    return h('form.col', {
        onsubmit: (e)=>{
            e.preventDefault();
            go.click();
        }
    }, rows, go);
};
const idBox = ()=>box('아이디', '영어 소문자와 숫자 4~20자', {
        autocomplete: 'username',
        autocapitalize: 'none',
        spellcheck: false
    });
const passBox = (label, kind)=>box(label, '', {
        type: 'password',
        autocomplete: kind
    });
function login() {
    const id = idBox(), pass = passBox('비밀번호', 'current-password');
    return form('로그인', async ()=>{
        await post('/api/auth/login', {
            loginId: id.value,
            password: pass.value
        });
        done();
    }, id.row, pass.row);
}
function signup() {
    const id = idBox(), name = box('이름', '', {
        maxlength: 30,
        autocomplete: 'name'
    }), note = box('남길 말 (안 써도 됨)', '관리자에게 보입니다', {}), pass = me.demo ? null : passBox('비밀번호 (10자 이상)', 'new-password'), again = me.demo ? null : passBox('비밀번호 한 번 더', 'new-password');
    const run = async ()=>{
        if (pass && pass.value !== again.value) throw new Error('비밀번호 두 칸이 서로 다릅니다');
        await post('/api/auth/signup', {
            loginId: id.value,
            name: name.value,
            note: note.value,
            ...pass && {
                password: pass.value
            }
        });
        done();
    };
    return h('div.col', me.demo && h('div.note', '이 기기 안에서만 되는 연습입니다. 비밀번호는 받지 않고, 적은 내용은 어디로도 보내지 않습니다. 진짜 이름 대신 아무 이름이나 넣으세요.'), form('가입 신청', run, id.row, name.row, pass?.row, again?.row, note.row));
}
function setPassword() {
    const code = box('받은 코드', '관리자에게 받은 코드입니다. 하루가 지나면 못 씁니다', {
        autocomplete: 'one-time-code'
    }), pass = passBox('새 비밀번호 (10자 이상)', 'new-password');
    return form('비밀번호 정하기', async ()=>{
        await post('/api/auth/password', {
            code: code.value.trim(),
            password: pass.value
        });
        history.replaceState(null, '', '#dashboard');
        done();
    }, code.row, pass.row);
}
const WAIT = {
    pending: [
        '가입 신청을 받았습니다',
        '관리자가 승인하면 바로 쓸 수 있습니다. 승인되면 3일 무료 체험이 시작됩니다.'
    ],
    rejected: [
        '가입이 승인되지 않았습니다',
        '궁금한 점은 관리자에게 물어보세요.'
    ],
    stopped: [
        '이용이 정지된 계정입니다',
        '관리자에게 물어보세요. 저장한 자료는 그대로 있습니다.'
    ]
};
export function auth(page) {
    if (me.member) {
        const [title, text] = WAIT[me.member.status] ?? WAIT.pending;
        return void page.append(h('div.card.auth', empty('user', title, text, h('div.row', {
            style: 'justify-content:center'
        }, btn('승인됐는지 확인', done, 'primary', {
            ic: 'sync'
        }), btn('로그아웃', logout)))));
    }
    let tab = location.hash === '#code' ? 'code' : me.demo ? 'signup' : 'login';
    const body = h('div.col'), VIEWS = {
        login,
        signup,
        code: setPassword
    }, NAMES = [
        [
            'login',
            '로그인'
        ],
        [
            'signup',
            '회원가입'
        ],
        [
            'code',
            '코드로 비밀번호 정하기'
        ]
    ].filter(([k])=>!me.demo || k === 'signup');
    const draw = ()=>fill(body, NAMES.length > 1 && tabs(NAMES, tab, (t)=>{
            tab = t;
            draw();
        }), VIEWS[tab]());
    draw();
    page.append(card('셀러데스크', '해외 상품 수집부터 마켓 등록, 주문 처리까지 한곳에서 합니다.', body));
}
export async function logout() {
    await post('/api/auth/logout');
    toast('로그아웃했습니다');
    done();
}
