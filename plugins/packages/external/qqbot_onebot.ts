/* METADATA
{
    "name": "qqbot_onebot",
    "display_name": {
        "zh": "QQ 机器人 (OneBot)",
        "en": "QQ Bot (OneBot)"
    },
    "description": {
        "zh": "通过 OneBot v11 协议连接 QQ 机器人后端（NapCat / LLOneBot / Lagrange.Core / go-cqhttp 等）。支持发送私聊/群聊消息、获取好友/群列表、查询消息记录。",
        "en": "Connect to QQ bot backends (NapCat / LLOneBot / Lagrange.Core / go-cqhttp) via OneBot v11 protocol. Send private/group messages, list friends/groups, query message history."
    },
    "category": "Chat",
    "env": [
        {
            "name": "QQBOT_HTTP_URL",
            "description": { "zh": "OneBot HTTP API 地址（必填，如 http://127.0.0.1:3000）", "en": "OneBot HTTP API base URL (required, e.g. http://127.0.0.1:3000)" },
            "required": true
        },
        {
            "name": "QQBOT_ACCESS_TOKEN",
            "description": { "zh": "OneBot Access Token（可选，后端配置了鉴权时必填）", "en": "OneBot access token (optional, required when backend has auth)" },
            "required": false
        }
    ],
    "tools": [
        {
            "name": "send_private_message",
            "description": { "zh": "发送 QQ 私聊消息给指定用户。", "en": "Send a private QQ message to a user." },
            "parameters": [
                { "name": "user_id", "description": { "zh": "目标 QQ 号", "en": "Target QQ number" }, "type": "string", "required": true },
                { "name": "message", "description": { "zh": "消息内容（支持 CQ 码）", "en": "Message content (CQ codes supported)" }, "type": "string", "required": true }
            ]
        },
        {
            "name": "send_group_message",
            "description": { "zh": "发送 QQ 群消息到指定群。", "en": "Send a QQ group message to a group." },
            "parameters": [
                { "name": "group_id", "description": { "zh": "目标群号", "en": "Target group number" }, "type": "string", "required": true },
                { "name": "message", "description": { "zh": "消息内容（支持 CQ 码）", "en": "Message content (CQ codes supported)" }, "type": "string", "required": true }
            ]
        },
        {
            "name": "get_friend_list",
            "description": { "zh": "获取好友列表（返回 QQ 号和昵称）。", "en": "Get friend list (returns QQ numbers and nicknames)." },
            "parameters": []
        },
        {
            "name": "get_group_list",
            "description": { "zh": "获取群列表（返回群号和群名）。", "en": "Get group list (returns group numbers and names)." },
            "parameters": []
        },
        {
            "name": "get_group_member_list",
            "description": { "zh": "获取指定群的成员列表。", "en": "Get member list of a specific group." },
            "parameters": [
                { "name": "group_id", "description": { "zh": "目标群号", "en": "Target group number" }, "type": "string", "required": true }
            ]
        },
        {
            "name": "get_login_info",
            "description": { "zh": "获取机器人登录账号信息（QQ 号和昵称）。", "en": "Get bot login account info (QQ number and nickname)." },
            "parameters": []
        },
        {
            "name": "recall_message",
            "description": { "zh": "撤回指定 message_id 的消息。", "en": "Recall a message by message_id." },
            "parameters": [
                { "name": "message_id", "description": { "zh": "要撤回的消息 ID", "en": "Message ID to recall" }, "type": "string", "required": true }
            ]
        }
    ]
}*/

const qqbot = (function () {
    function getBaseUrl(): string {
        const url = ToolPkg.getEnv("QQBOT_HTTP_URL");
        if (!url) {
            throw new Error("未配置 QQBOT_HTTP_URL 环境变量");
        }
        return url.replace(/\/+$/, "");
    }

    function getHeaders(): Record<string, string> {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        const token = ToolPkg.getEnv("QQBOT_ACCESS_TOKEN");
        if (token) {
            headers["Authorization"] = "Bearer " + token;
        }
        return headers;
    }

    async function callApi(action: string, params: any): Promise<any> {
        const client = OkHttp.newClient();
        const request = client.newRequest()
            .url(getBaseUrl() + "/" + action)
            .method("POST")
            .headers(getHeaders())
            .jsonBody(params || {});
        const response = await request.build().execute();
        if (!response.isSuccessful()) {
            throw new Error(`HTTP 错误! 状态码: ${response.statusCode}`);
        }
        const data = JSON.parse(response.content);
        if (data.status !== "ok") {
            throw new Error(`OneBot API 返回错误: ${data.msg || data.wording || "未知错误"} (retcode: ${data.retcode})`);
        }
        return data.data;
    }

    function parseCQ(message: string): any[] {
        const segments: any[] = [];
        const regex = /\[CQ:([a-z]+)((?:,[^\[\]]+)*)\]/g;
        let lastIndex = 0;
        let match;
        while ((match = regex.exec(message)) !== null) {
            if (match.index > lastIndex) {
                segments.push({ type: "text", data: { text: message.slice(lastIndex, match.index) } });
            }
            const attrs: Record<string, string> = {};
            const attrRegex = /,([^,=]+)=([^,\]]+)/g;
            let attrMatch;
            while ((attrMatch = attrRegex.exec(match[2])) !== null) {
                attrs[attrMatch[1]] = attrMatch[2];
            }
            segments.push({ type: match[1], data: attrs });
            lastIndex = regex.lastIndex;
        }
        if (lastIndex < message.length) {
            segments.push({ type: "text", data: { text: message.slice(lastIndex) } });
        }
        if (segments.length === 0) {
            segments.push({ type: "text", data: { text: message } });
        }
        return segments;
    }

    async function send_private_message(params: any): Promise<string> {
        const { user_id, message } = params;
        if (!user_id) throw new Error("user_id 不能为空");
        if (!message) throw new Error("message 不能为空");
        await callApi("send_private_msg", { user_id: Number(user_id), message: parseCQ(message) });
        return `已发送私聊消息给 QQ ${user_id}: ${message}`;
    }

    async function send_group_message(params: any): Promise<string> {
        const { group_id, message } = params;
        if (!group_id) throw new Error("group_id 不能为空");
        if (!message) throw new Error("message 不能为空");
        await callApi("send_group_msg", { group_id: Number(group_id), message: parseCQ(message) });
        return `已发送群消息到群 ${group_id}: ${message}`;
    }

    async function get_friend_list(): Promise<string> {
        const friends = await callApi("get_friend_list", {});
        if (!friends || friends.length === 0) return "好友列表为空。";
        const lines = friends.map((f: any, i: number) => `${i + 1}. ${f.user_id} (${f.nickname})`);
        return `好友列表 (共 ${friends.length} 人):\n${lines.join("\n")}`;
    }

    async function get_group_list(): Promise<string> {
        const groups = await callApi("get_group_list", {});
        if (!groups || groups.length === 0) return "群列表为空。";
        const lines = groups.map((g: any, i: number) => `${i + 1}. ${g.group_id} (${g.group_name})`);
        return `群列表 (共 ${groups.length} 个):\n${lines.join("\n")}`;
    }

    async function get_group_member_list(params: any): Promise<string> {
        const { group_id } = params;
        if (!group_id) throw new Error("group_id 不能为空");
        const members = await callApi("get_group_member_list", { group_id: Number(group_id) });
        if (!members || members.length === 0) return `群 ${group_id} 成员列表为空。`;
        const lines = members.map((m: any, i: number) => `${i + 1}. ${m.user_id} (${m.nickname || m.card || "未知"})`);
        return `群 ${group_id} 成员 (共 ${members.length} 人):\n${lines.join("\n")}`;
    }

    async function get_login_info(): Promise<string> {
        const info = await callApi("get_login_info", {});
        return `机器人账号: ${info.user_id} (${info.nickname})`;
    }

    async function recall_message(params: any): Promise<string> {
        const { message_id } = params;
        if (!message_id) throw new Error("message_id 不能为空");
        await callApi("delete_msg", { message_id: Number(message_id) });
        return `已撤回消息 ${message_id}`;
    }

    async function wrap<T>(func: (params: any) => Promise<T>, params: any, successMsg: string, failMsg: string): Promise<void> {
        try {
            const result = await func(params);
            complete({ success: true, message: successMsg, data: result });
        } catch (error) {
            console.error(`QQ Bot 插件执行失败: ${error.message}`);
            complete({ success: false, message: `${failMsg}: ${error.message}`, error_stack: error.stack });
        }
    }

    return {
        send_private_message: (p: any) => wrap(send_private_message, p, "私聊消息发送完成", "私聊消息发送失败"),
        send_group_message: (p: any) => wrap(send_group_message, p, "群消息发送完成", "群消息发送失败"),
        get_friend_list: () => wrap(get_friend_list, {}, "好友列表获取完成", "好友列表获取失败"),
        get_group_list: () => wrap(get_group_list, {}, "群列表获取完成", "群列表获取失败"),
        get_group_member_list: (p: any) => wrap(get_group_member_list, p, "群成员列表获取完成", "群成员列表获取失败"),
        get_login_info: () => wrap(get_login_info, {}, "登录信息获取完成", "登录信息获取失败"),
        recall_message: (p: any) => wrap(recall_message, p, "消息撤回完成", "消息撤回失败"),
    };
})();

exports.send_private_message = qqbot.send_private_message;
exports.send_group_message = qqbot.send_group_message;
exports.get_friend_list = qqbot.get_friend_list;
exports.get_group_list = qqbot.get_group_list;
exports.get_group_member_list = qqbot.get_group_member_list;
exports.get_login_info = qqbot.get_login_info;
exports.recall_message = qqbot.recall_message;
