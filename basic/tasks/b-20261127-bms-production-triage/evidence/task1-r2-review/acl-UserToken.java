package com.ecog.acl.entity;

import java.io.Serializable;
import java.util.Date;

/**
 * Created by daming on 2018/12/28.
 * @author: daming
 */
public class UserToken extends BaseEntity<UserToken> {
    private String id;
    private Integer userId;
    private String appId;
    private Date expireTime;

    @Override
    protected Serializable pkVal() {
        return this.getId();
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public Integer getUserId() {
        return userId;
    }

    public void setUserId(Integer userId) {
        this.userId = userId;
    }

    public String getAppId() {
        return appId;
    }

    public void setAppId(String appId) {
        this.appId = appId;
    }

    public Date getExpireTime() {
        return expireTime;
    }

    public void setExpireTime(Date expireTime) {
        this.expireTime = expireTime;
    }

    /**
     * 统一token有效期判断；NULL、恰到期和已过期均无效。
     * Date按绝对时间比较，调用方传入当前时间，便于固定时间做边界测试。
     */
    public boolean isValid(Date now) {
        return expireTime != null && now != null && expireTime.after(now);
    }
}
