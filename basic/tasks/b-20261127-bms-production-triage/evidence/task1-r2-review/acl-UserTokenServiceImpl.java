package com.ecog.acl.service.impl;

import com.baomidou.mybatisplus.mapper.EntityWrapper;
import com.baomidou.mybatisplus.mapper.Wrapper;
import com.baomidou.mybatisplus.service.impl.ServiceImpl;
import com.ecog.acl.dao.UserTokenDao;
import com.ecog.acl.entity.UserToken;
import com.ecog.acl.exception.SystemException;
import com.ecog.acl.service.UserTokenService;
import org.springframework.stereotype.Service;


/**
 * Created by daming on 2019/1/2.
 * @author daming
 */
@Service
public class UserTokenServiceImpl extends ServiceImpl<UserTokenDao, UserToken> implements UserTokenService {
    /**
     * 根据主键id获取UserToken
     * @param id
     * @return
     * @throws SystemException
     */
    @Override
    public UserToken getById(String id) throws SystemException {
        Wrapper<UserToken> wrapper = new EntityWrapper();
        wrapper.eq("id", id);
        return this.selectOne(wrapper);
    }

    /**
     * 根据userId删除UserToken
     * @param userId
     * @return
     */
    @Override
    public boolean deleteByUserId(String userId) throws SystemException{
        Wrapper<UserToken> wrapper = new EntityWrapper();
        wrapper.eq("user_id", userId);
        return this.delete(wrapper);
    }

    /**
     * 根据token(id)删除UserToken，用于登出吊销
     * @param id token即主键
     * @return
     */
    @Override
    public boolean deleteByToken(String id) throws SystemException {
        Wrapper<UserToken> wrapper = new EntityWrapper();
        wrapper.eq("id", id);
        return this.delete(wrapper);
    }
}
